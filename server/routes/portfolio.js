// ═══════════════════════════════════════
// Wininvest — Portfolio Routes
// GET /api/portfolio
// GET /api/portfolio/holdings
// ═══════════════════════════════════════
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import supabase from '../config/database.js';
import { apiError, apiSuccess } from '../utils/helpers.js';
import { getSimplePrices } from '../services/coingecko.js';
import { accrueInterestForUser } from '../utils/interest.js';

const router = Router();
router.use(requireAuth);

// ── GET /api/portfolio ──
// Returns portfolio summary with live-calculated totals
router.get('/', async (req, res) => {
  try {
    await accrueInterestForUser(req.user.id);
    // Get portfolio record
    let { data: portfolio, error: portErr } = await supabase
      .from('portfolios')
      .select('*')
      .eq('user_id', req.user.id)
      .single();

    if (portErr || !portfolio) {
      // Auto-create portfolio in db with 0 balance
      const { data: newPortfolio, error: createPortErr } = await supabase
        .from('portfolios')
        .insert({ user_id: req.user.id, balance: 0, total_deposited: 0 })
        .select('*')
        .single();
      
      if (createPortErr) {
        portfolio = { balance: 0, total_deposited: 0 };
      } else {
        portfolio = newPortfolio;
      }
    }

    // Get holdings
    const { data: holdings } = await supabase
      .from('holdings')
      .select('*')
      .eq('user_id', req.user.id)
      .gt('quantity', 0);

    let holdingsValue = 0;
    let totalCost = 0;

    if (holdings && holdings.length > 0) {
      // Fetch live prices for held assets
      const coinIds = holdings.map(h => h.asset_id).join(',');
      try {
        const prices = await getSimplePrices(coinIds);
        holdings.forEach(h => {
          const priceData = prices[h.asset_id];
          const currentPrice = priceData ? priceData.usd : h.avg_buy_price;
          h.current_price = currentPrice;
          h.current_value = currentPrice * parseFloat(h.quantity);
          h.cost_basis = parseFloat(h.avg_buy_price) * parseFloat(h.quantity);
          h.pnl = h.current_value - h.cost_basis;
          h.pnl_percentage = h.cost_basis > 0 ? ((h.pnl / h.cost_basis) * 100) : 0;
          holdingsValue += h.current_value;
          totalCost += h.cost_basis;
        });
      } catch {
        // Fallback to avg_buy_price if API fails
        holdings.forEach(h => {
          h.current_price = parseFloat(h.avg_buy_price);
          h.current_value = h.current_price * parseFloat(h.quantity);
          h.cost_basis = h.current_value;
          h.pnl = 0;
          h.pnl_percentage = 0;
          holdingsValue += h.current_value;
          totalCost += h.cost_basis;
        });
      }
    }

    const balance = parseFloat(portfolio.balance);
    const totalValue = balance + holdingsValue;
    const totalPnl = holdingsValue - totalCost;

    return apiSuccess(res, {
      balance,
      total_deposited: parseFloat(portfolio.total_deposited),
      holdings_value: holdingsValue,
      total_value: totalValue,
      total_pnl: totalPnl,
      pnl_percentage: totalCost > 0 ? ((totalPnl / totalCost) * 100) : 0,
      assets_count: holdings ? holdings.filter(h => parseFloat(h.quantity) > 0).length : 0
    });
  } catch (err) {
    console.error('Portfolio error:', err);
    return apiError(res, 500, 'Failed to fetch portfolio');
  }
});

// ── GET /api/portfolio/holdings ──
router.get('/holdings', async (req, res) => {
  try {
    await accrueInterestForUser(req.user.id);
    const { data: holdings, error } = await supabase
      .from('holdings')
      .select('*')
      .eq('user_id', req.user.id)
      .gt('quantity', 0)
      .order('quantity', { ascending: false });

    if (error) throw error;

    if (!holdings || holdings.length === 0) {
      return apiSuccess(res, []);
    }

    // Enrich with live prices
    const coinIds = holdings.map(h => h.asset_id).join(',');
    try {
      const prices = await getSimplePrices(coinIds);
      const enriched = holdings.map(h => {
        const priceData = prices[h.asset_id];
        const currentPrice = priceData ? priceData.usd : parseFloat(h.avg_buy_price);
        const quantity = parseFloat(h.quantity);
        const avgBuy = parseFloat(h.avg_buy_price);
        const currentValue = currentPrice * quantity;
        const costBasis = avgBuy * quantity;

        return {
          ...h,
          current_price: currentPrice,
          price_change_24h: priceData ? priceData.usd_24h_change : 0,
          current_value: currentValue,
          cost_basis: costBasis,
          pnl: currentValue - costBasis,
          pnl_percentage: costBasis > 0 ? ((currentValue - costBasis) / costBasis) * 100 : 0
        };
      });

      return apiSuccess(res, enriched);
    } catch {
      // Return holdings without live enrichment
      return apiSuccess(res, holdings.map(h => ({
        ...h,
        current_price: parseFloat(h.avg_buy_price),
        current_value: parseFloat(h.avg_buy_price) * parseFloat(h.quantity),
        pnl: 0,
        pnl_percentage: 0
      })));
    }
  } catch (err) {
    console.error('Holdings error:', err);
    return apiError(res, 500, 'Failed to fetch holdings');
  }
});

export default router;
