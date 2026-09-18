// ═══════════════════════════════════════
// Wininvest — Payment Routes
// ═══════════════════════════════════════
import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import supabase from '../config/database.js';
import requireAuth from '../middleware/auth.js';
import { apiError, apiSuccess, sanitize } from '../utils/helpers.js';

const router = Router();
const getDirname = () => {
  if (typeof __dirname !== 'undefined') return __dirname;
  if (typeof import.meta !== 'undefined' && import.meta.url) {
    try { return path.dirname(fileURLToPath(import.meta.url)); } catch (_) {}
  }
  return process.cwd();
};
const __dirname = getDirname();
const CONFIG_PATH = fs.existsSync(path.join(__dirname, '../config/paymentMethods.json'))
  ? path.join(__dirname, '../config/paymentMethods.json')
  : path.join(process.cwd(), 'server/config/paymentMethods.json');

// Helper to read enabled methods
function getEnabledMethods() {
  try {
    const data = fs.readFileSync(CONFIG_PATH, 'utf8');
    const methods = JSON.parse(data).methods || [];
    return methods.filter(m => m.enabled);
  } catch (err) {
    console.error('Error reading payment methods:', err);
    return [];
  }
}

// ── GET /api/payments/methods ──
// Returns active payment methods (public, so anyone can see options)
router.get('/methods', (req, res) => {
  const methods = getEnabledMethods();
  return apiSuccess(res, methods);
});

// ── POST /api/payments/deposit ──
// User submits a deposit notification
router.post('/deposit', requireAuth, async (req, res) => {
  try {
    const { method_id, amount_usd, quantity, tx_hash } = req.body;

    if (!method_id || !amount_usd || parseFloat(amount_usd) <= 0) {
      return apiError(res, 400, 'Method ID and a valid positive amount in USD are required');
    }

    // Find the configured payment method details
    const methods = getEnabledMethods();
    const method = methods.find(m => m.id === method_id.toLowerCase());
    if (!method) {
      return apiError(res, 400, 'Unsupported payment method');
    }

    const cleanTxHash = tx_hash ? sanitize(tx_hash).trim() : null;

    // Create a pending transaction record in Supabase
    const { data: transaction, error } = await supabase
      .from('transactions')
      .insert({
        user_id: req.user.id,
        type: 'deposit',
        asset_symbol: method.symbol,
        asset_id: method.id,
        asset_name: method.name,
        quantity: quantity ? parseFloat(quantity) : null,
        price_at_time: quantity ? parseFloat(amount_usd) / parseFloat(quantity) : null,
        total_amount: parseFloat(amount_usd),
        status: 'pending',
        tx_hash: cleanTxHash
      })
      .select('*')
      .single();

    if (error) throw error;

    return apiSuccess(res, {
      message: 'Deposit notification submitted successfully. Your funds will be credited once verified by our team.',
      transaction
    }, 201);
  } catch (err) {
    console.error('Deposit route error:', err);
    return apiError(res, 500, 'Failed to submit deposit notification');
  }
});

// ── GET /api/payments/deposits ──
// Retrieves user's deposit transactions history
router.get('/deposits', requireAuth, async (req, res) => {
  try {
    const { data: deposits, error } = await supabase
      .from('transactions')
      .select('*')
      .eq('user_id', req.user.id)
      .eq('type', 'deposit')
      .order('created_at', { ascending: false });

    if (error) throw error;

    return apiSuccess(res, deposits);
  } catch (err) {
    console.error('Get deposits error:', err);
    return apiError(res, 500, 'Failed to fetch deposits history');
  }
});

export default router;
