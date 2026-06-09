// ═══════════════════════════════════════
// Wininvest — Transaction Routes
// GET  /api/transactions
// POST /api/transactions
// ═══════════════════════════════════════
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import supabase from '../config/database.js';
import { apiError, apiSuccess, parsePagination, sanitize } from '../utils/helpers.js';
import { getSimplePrices } from '../services/coingecko.js';
import { accrueInterestForUser } from '../utils/interest.js';

const router = Router();
router.use(requireAuth);

// ── GET /api/transactions ──
router.get('/', async (req, res) => {
  try {
    await accrueInterestForUser(req.user.id);
    const { page, limit, offset } = parsePagination(req.query);
    const type = req.query.type; // buy, sell, deposit, withdraw
    const startDate = req.query.start;
    const endDate = req.query.end;

    let query = supabase
      .from('transactions')
      .select('*', { count: 'exact' })
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (type && ['buy', 'sell', 'deposit', 'withdraw'].includes(type)) {
      query = query.eq('type', type);
    }
    if (startDate) {
      query = query.gte('created_at', startDate);
    }
    if (endDate) {
      query = query.lte('created_at', endDate);
    }

    const { data, count, error } = await query;
    if (error) throw error;

    return apiSuccess(res, {
      transactions: data || [],
      pagination: {
        page,
        limit,
        total: count || 0,
        totalPages: Math.ceil((count || 0) / limit)
      }
    });
  } catch (err) {
    console.error('Transactions list error:', err);
    return apiError(res, 500, 'Failed to fetch transactions');
  }
});

// ── POST /api/transactions ──
router.post('/', async (req, res) => {
  try {
    const { type, asset_symbol, asset_id, asset_name, quantity, amount } = req.body;

    if (!type || !['buy', 'sell', 'deposit', 'withdraw'].includes(type)) {
      return apiError(res, 400, 'Invalid transaction type');
    }

    // Get user portfolio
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
        return apiError(res, 404, 'Portfolio not found and could not be initialized');
      }
      portfolio = newPortfolio;
    }

    const balance = parseFloat(portfolio.balance);

    // ── DEPOSIT ──
    if (type === 'deposit') {
      const depositAmount = parseFloat(amount);
      if (!depositAmount || depositAmount <= 0) {
        return apiError(res, 400, 'Invalid deposit amount');
      }

      // Update balance
      const newBalance = balance + depositAmount;
      await supabase
        .from('portfolios')
        .update({
          balance: newBalance,
          total_deposited: parseFloat(portfolio.total_deposited) + depositAmount,
          last_updated: new Date().toISOString()
        })
        .eq('user_id', req.user.id);

      // Record transaction
      const { data: txn, error: txnErr } = await supabase
        .from('transactions')
        .insert({
          user_id: req.user.id,
          type: 'deposit',
          total_amount: depositAmount,
          status: 'completed'
        })
        .select()
        .single();

      if (txnErr) throw txnErr;

      return apiSuccess(res, { transaction: txn, new_balance: newBalance }, 201);
    }

    // ── WITHDRAW ──
    if (type === 'withdraw') {
      const withdrawAmount = parseFloat(amount);
      if (!withdrawAmount || withdrawAmount <= 0) {
        return apiError(res, 400, 'Invalid withdrawal amount');
      }
      if (withdrawAmount > balance) {
        return apiError(res, 400, 'Insufficient balance');
      }

      const newBalance = balance - withdrawAmount;
      await supabase
        .from('portfolios')
        .update({ balance: newBalance, last_updated: new Date().toISOString() })
        .eq('user_id', req.user.id);

      const { data: txn } = await supabase
        .from('transactions')
        .insert({
          user_id: req.user.id,
          type: 'withdraw',
          total_amount: withdrawAmount,
          status: 'completed'
        })
        .select()
        .single();

      return apiSuccess(res, { transaction: txn, new_balance: newBalance }, 201);
    }

    // ── BUY ──
    if (type === 'buy') {
      if (!asset_symbol || !asset_id) {
        return apiError(res, 400, 'Asset symbol and ID are required');
      }
      const buyQuantity = parseFloat(quantity);
      if (!buyQuantity || buyQuantity <= 0) {
        return apiError(res, 400, 'Invalid quantity');
      }

      // Get current price
      let currentPrice;
      try {
        const prices = await getSimplePrices(asset_id);
        currentPrice = prices[asset_id]?.usd;
      } catch {
        return apiError(res, 502, 'Unable to fetch current price');
      }

      if (!currentPrice) {
        return apiError(res, 404, 'Price not available for this asset');
      }

      const totalCost = currentPrice * buyQuantity;
      if (totalCost > balance) {
        return apiError(res, 400, `Insufficient balance. Need $${totalCost.toFixed(2)}, have $${balance.toFixed(2)}`);
      }

      // Deduct from balance
      await supabase
        .from('portfolios')
        .update({ balance: balance - totalCost, last_updated: new Date().toISOString() })
        .eq('user_id', req.user.id);

      // Update or create holding
      const { data: existingHolding } = await supabase
        .from('holdings')
        .select('*')
        .eq('user_id', req.user.id)
        .eq('asset_symbol', asset_symbol.toUpperCase())
        .single();

      if (existingHolding) {
        // Update: recalculate average buy price
        const oldQty = parseFloat(existingHolding.quantity);
        const oldAvg = parseFloat(existingHolding.avg_buy_price);
        const newQty = oldQty + buyQuantity;
        const newAvg = ((oldAvg * oldQty) + (currentPrice * buyQuantity)) / newQty;

        await supabase
          .from('holdings')
          .update({ quantity: newQty, avg_buy_price: newAvg })
          .eq('id', existingHolding.id);
      } else {
        // Create new holding
        await supabase.from('holdings').insert({
          user_id: req.user.id,
          asset_symbol: asset_symbol.toUpperCase(),
          asset_id,
          asset_name: sanitize(asset_name || asset_symbol),
          quantity: buyQuantity,
          avg_buy_price: currentPrice
        });
      }

      // Record transaction
      const { data: txn } = await supabase
        .from('transactions')
        .insert({
          user_id: req.user.id,
          type: 'buy',
          asset_symbol: asset_symbol.toUpperCase(),
          asset_id,
          asset_name: sanitize(asset_name || asset_symbol),
          quantity: buyQuantity,
          price_at_time: currentPrice,
          total_amount: totalCost,
          status: 'completed'
        })
        .select()
        .single();

      return apiSuccess(res, {
        transaction: txn,
        new_balance: balance - totalCost,
        price: currentPrice
      }, 201);
    }

    // ── SELL ──
    if (type === 'sell') {
      if (!asset_symbol || !asset_id) {
        return apiError(res, 400, 'Asset symbol and ID are required');
      }
      const sellQuantity = parseFloat(quantity);
      if (!sellQuantity || sellQuantity <= 0) {
        return apiError(res, 400, 'Invalid quantity');
      }

      // Check holding
      const { data: holding } = await supabase
        .from('holdings')
        .select('*')
        .eq('user_id', req.user.id)
        .eq('asset_symbol', asset_symbol.toUpperCase())
        .single();

      if (!holding || parseFloat(holding.quantity) < sellQuantity) {
        return apiError(res, 400, 'Insufficient holdings');
      }

      // Get current price
      let currentPrice;
      try {
        const prices = await getSimplePrices(asset_id);
        currentPrice = prices[asset_id]?.usd;
      } catch {
        return apiError(res, 502, 'Unable to fetch current price');
      }

      if (!currentPrice) {
        return apiError(res, 404, 'Price not available');
      }

      const totalProceeds = currentPrice * sellQuantity;
      const newQty = parseFloat(holding.quantity) - sellQuantity;

      // Add proceeds to balance
      await supabase
        .from('portfolios')
        .update({ balance: balance + totalProceeds, last_updated: new Date().toISOString() })
        .eq('user_id', req.user.id);

      // Update holding
      if (newQty <= 0.00000001) {
        await supabase.from('holdings').delete().eq('id', holding.id);
      } else {
        await supabase
          .from('holdings')
          .update({ quantity: newQty })
          .eq('id', holding.id);
      }

      // Record transaction
      const { data: txn } = await supabase
        .from('transactions')
        .insert({
          user_id: req.user.id,
          type: 'sell',
          asset_symbol: asset_symbol.toUpperCase(),
          asset_id,
          asset_name: sanitize(asset_name || asset_symbol),
          quantity: sellQuantity,
          price_at_time: currentPrice,
          total_amount: totalProceeds,
          status: 'completed'
        })
        .select()
        .single();

      return apiSuccess(res, {
        transaction: txn,
        new_balance: balance + totalProceeds,
        price: currentPrice
      }, 201);
    }
  } catch (err) {
    console.error('Transaction error:', err);
    return apiError(res, 500, 'Transaction failed');
  }
});

export default router;
