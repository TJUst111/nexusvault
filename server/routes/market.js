// ═══════════════════════════════════════
// NexusVault — Market API Routes
// GET /api/market/prices
// GET /api/market/detail/:coinId
// GET /api/market/chart/:coinId
// GET /api/market/trending
// GET /api/market/search
// GET /api/market/stream (SSE)
// ═══════════════════════════════════════
import { Router } from 'express';
import { marketLimiter } from '../middleware/rateLimit.js';
import { apiError, apiSuccess } from '../utils/helpers.js';
import { getMarketPrices, getCoinDetail, getCoinChart, getTrending, searchCoins, getSimplePrices } from '../services/coingecko.js';
import { addClient } from '../services/priceStream.js';

const router = Router();

// ── GET /api/market/prices ──
router.get('/prices', marketLimiter, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const perPage = Math.min(100, parseInt(req.query.per_page) || 50);
    const order = req.query.order || 'market_cap_desc';

    const data = await getMarketPrices(page, perPage, order);
    return apiSuccess(res, data);
  } catch (err) {
    console.error('Market prices error:', err);
    return apiError(res, 502, 'Failed to fetch market data');
  }
});

// ── GET /api/market/detail/:coinId ──
router.get('/detail/:coinId', marketLimiter, async (req, res) => {
  try {
    const data = await getCoinDetail(req.params.coinId);
    return apiSuccess(res, data);
  } catch (err) {
    console.error('Coin detail error:', err);
    return apiError(res, 502, 'Failed to fetch coin details');
  }
});

// ── GET /api/market/chart/:coinId ──
router.get('/chart/:coinId', marketLimiter, async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 7;
    const data = await getCoinChart(req.params.coinId, days);
    return apiSuccess(res, data);
  } catch (err) {
    console.error('Chart data error:', err);
    return apiError(res, 502, 'Failed to fetch chart data');
  }
});

// ── GET /api/market/trending ──
router.get('/trending', marketLimiter, async (req, res) => {
  try {
    const data = await getTrending();
    return apiSuccess(res, data);
  } catch (err) {
    console.error('Trending error:', err);
    return apiError(res, 502, 'Failed to fetch trending data');
  }
});

// ── GET /api/market/search?q=bitcoin ──
router.get('/search', marketLimiter, async (req, res) => {
  try {
    const query = req.query.q;
    if (!query || query.length < 2) {
      return apiError(res, 400, 'Search query must be at least 2 characters');
    }
    const data = await searchCoins(query);
    return apiSuccess(res, data);
  } catch (err) {
    console.error('Search error:', err);
    return apiError(res, 502, 'Search failed');
  }
});

// ── GET /api/market/simple?ids=bitcoin,ethereum ──
router.get('/simple', marketLimiter, async (req, res) => {
  try {
    const ids = req.query.ids;
    if (!ids) {
      return apiError(res, 400, 'Coin IDs required');
    }
    const data = await getSimplePrices(ids);
    return apiSuccess(res, data);
  } catch (err) {
    console.error('Simple prices error:', err);
    return apiError(res, 502, 'Failed to fetch prices');
  }
});

// ── GET /api/market/stream (SSE) ──
router.get('/stream', (req, res) => {
  addClient(res);
});

export default router;
