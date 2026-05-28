// ═══════════════════════════════════════
// NexusVault — Watchlist Routes
// GET    /api/watchlist
// POST   /api/watchlist
// DELETE /api/watchlist/:assetId
// ═══════════════════════════════════════
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import supabase from '../config/database.js';
import { apiError, apiSuccess, sanitize } from '../utils/helpers.js';
import { getSimplePrices } from '../services/coingecko.js';

const router = Router();
router.use(requireAuth);

// ── GET /api/watchlist ──
router.get('/', async (req, res) => {
  try {
    const { data: items, error } = await supabase
      .from('watchlist')
      .select('*')
      .eq('user_id', req.user.id)
      .order('added_at', { ascending: false });

    if (error) throw error;

    if (!items || items.length === 0) {
      return apiSuccess(res, []);
    }

    // Enrich with live prices
    try {
      const coinIds = items.map(i => i.asset_id).join(',');
      const prices = await getSimplePrices(coinIds);

      const enriched = items.map(item => ({
        ...item,
        current_price: prices[item.asset_id]?.usd || null,
        price_change_24h: prices[item.asset_id]?.usd_24h_change || null,
        market_cap: prices[item.asset_id]?.usd_market_cap || null
      }));

      return apiSuccess(res, enriched);
    } catch {
      return apiSuccess(res, items);
    }
  } catch (err) {
    console.error('Watchlist fetch error:', err);
    return apiError(res, 500, 'Failed to fetch watchlist');
  }
});

// ── POST /api/watchlist ──
router.post('/', async (req, res) => {
  try {
    const assetSymbol = sanitize(req.body.asset_symbol).toUpperCase();
    const assetId = sanitize(req.body.asset_id);
    const assetName = sanitize(req.body.asset_name);

    if (!assetSymbol || !assetId) {
      return apiError(res, 400, 'Asset symbol and ID are required');
    }

    // Check if already in watchlist
    const { data: existing } = await supabase
      .from('watchlist')
      .select('id')
      .eq('user_id', req.user.id)
      .eq('asset_symbol', assetSymbol)
      .single();

    if (existing) {
      return apiError(res, 409, 'Asset already in watchlist');
    }

    // Check watchlist limit (max 50)
    const { count } = await supabase
      .from('watchlist')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', req.user.id);

    if (count >= 50) {
      return apiError(res, 400, 'Watchlist limit reached (max 50)');
    }

    const { data, error } = await supabase
      .from('watchlist')
      .insert({
        user_id: req.user.id,
        asset_symbol: assetSymbol,
        asset_id: assetId,
        asset_name: assetName
      })
      .select()
      .single();

    if (error) throw error;

    return apiSuccess(res, data, 201);
  } catch (err) {
    console.error('Watchlist add error:', err);
    return apiError(res, 500, 'Failed to add to watchlist');
  }
});

// ── DELETE /api/watchlist/:assetId ──
router.delete('/:assetId', async (req, res) => {
  try {
    const { error } = await supabase
      .from('watchlist')
      .delete()
      .eq('user_id', req.user.id)
      .eq('asset_id', req.params.assetId);

    if (error) throw error;

    return apiSuccess(res, { message: 'Removed from watchlist' });
  } catch (err) {
    console.error('Watchlist remove error:', err);
    return apiError(res, 500, 'Failed to remove from watchlist');
  }
});

export default router;
