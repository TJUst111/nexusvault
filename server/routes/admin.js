// ═══════════════════════════════════════
// Wininvest — Admin Routes
// ═══════════════════════════════════════
import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import supabase from '../config/database.js';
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

// Middleware: Verify Admin Key
function requireAdminKey(req, res, next) {
  const adminKey = process.env.ADMIN_KEY || 'wininvest-admin-secret-key-change-me';
  
  // Extract token from Authorization header or query parameter
  let token = req.headers.authorization || req.query.admin_key;
  
  if (token && token.startsWith('Bearer ')) {
    token = token.split(' ')[1];
  }

  if (!token || token !== adminKey) {
    return apiError(res, 401, 'Unauthorized admin access');
  }
  next();
}

// ── GET /api/admin/payment-methods ──
router.get('/payment-methods', requireAdminKey, (req, res) => {
  try {
    const data = fs.readFileSync(CONFIG_PATH, 'utf8');
    const methods = JSON.parse(data).methods || [];
    return apiSuccess(res, methods);
  } catch (err) {
    console.error('Admin get payment methods error:', err);
    return apiError(res, 500, 'Failed to fetch payment methods');
  }
});

// ── PUT /api/admin/payment-methods ──
router.put('/payment-methods', requireAdminKey, (req, res) => {
  try {
    const { methods } = req.body;
    if (!Array.isArray(methods)) {
      return apiError(res, 400, 'Invalid methods array');
    }

    // Save back to JSON file
    fs.writeFileSync(CONFIG_PATH, JSON.stringify({ methods }, null, 2), 'utf8');
    return apiSuccess(res, {
      message: 'Payment methods updated successfully',
      methods
    });
  } catch (err) {
    console.error('Admin update payment methods error:', err);
    return apiError(res, 500, 'Failed to save payment methods');
  }
});

// ── GET /api/admin/deposits ──
router.get('/deposits', requireAdminKey, async (req, res) => {
  try {
    // Select deposits joined with user name/email
    const { data: deposits, error } = await supabase
      .from('transactions')
      .select('*, users (email, full_name)')
      .eq('type', 'deposit')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return apiSuccess(res, deposits);
  } catch (err) {
    console.error('Admin get deposits error:', err);
    return apiError(res, 500, 'Failed to retrieve deposits');
  }
});

// ── PUT /api/admin/deposits/:id/approve ──
router.put('/deposits/:id/approve', requireAdminKey, async (req, res) => {
  try {
    const { id } = req.params;

    // 1. Fetch transaction
    const { data: txn, error: findError } = await supabase
      .from('transactions')
      .select('*')
      .eq('id', id)
      .single();

    if (!txn || findError) {
      return apiError(res, 404, 'Deposit transaction not found');
    }
    if (txn.status !== 'pending') {
      return apiError(res, 400, `Transaction cannot be approved; status is currently ${txn.status}`);
    }

    // 2. Mark transaction completed
    const { error: updateTxError } = await supabase
      .from('transactions')
      .update({ status: 'completed' })
      .eq('id', id);

    if (updateTxError) throw updateTxError;

    // 3. Fetch user portfolio
    const { data: portfolio, error: findPortError } = await supabase
      .from('portfolios')
      .select('balance, total_deposited')
      .eq('user_id', txn.user_id)
      .single();

    if (findPortError) throw findPortError;

    // 4. Update balance and total deposited cash
    const newBalance = parseFloat(portfolio.balance || 0) + parseFloat(txn.total_amount);
    const newDeposited = parseFloat(portfolio.total_deposited || 0) + parseFloat(txn.total_amount);

    const { error: updatePortError } = await supabase
      .from('portfolios')
      .update({ 
        balance: newBalance, 
        total_deposited: newDeposited,
        last_updated: new Date().toISOString()
      })
      .eq('user_id', txn.user_id);

    if (updatePortError) throw updatePortError;

    return apiSuccess(res, {
      message: 'Deposit approved and credited to user portfolio',
      transaction_id: id,
      new_balance: newBalance
    });
  } catch (err) {
    console.error('Admin approve deposit error:', err);
    return apiError(res, 500, 'Failed to approve deposit');
  }
});

// ── PUT /api/admin/deposits/:id/reject ──
router.put('/deposits/:id/reject', requireAdminKey, async (req, res) => {
  try {
    const { id } = req.params;

    // 1. Fetch transaction
    const { data: txn, error: findError } = await supabase
      .from('transactions')
      .select('*')
      .eq('id', id)
      .single();

    if (!txn || findError) {
      return apiError(res, 404, 'Deposit transaction not found');
    }
    if (txn.status !== 'pending') {
      return apiError(res, 400, `Transaction cannot be rejected; status is currently ${txn.status}`);
    }

    // 2. Mark transaction failed (rejected state)
    const { error: updateTxError } = await supabase
      .from('transactions')
      .update({ status: 'failed' })
      .eq('id', id);

    if (updateTxError) throw updateTxError;

    return apiSuccess(res, {
      message: 'Deposit transaction rejected',
      transaction_id: id
    });
  } catch (err) {
    console.error('Admin reject deposit error:', err);
    return apiError(res, 500, 'Failed to reject deposit');
  }
});

// ── GET /api/admin/stats ──
router.get('/stats', requireAdminKey, async (req, res) => {
  try {
    // 1. Get user count
    const { count: usersCount, error: userCountErr } = await supabase
      .from('users')
      .select('*', { count: 'exact', head: true });

    if (userCountErr) throw userCountErr;

    // 2. Get all transactions
    const { data: allTx, error: txErr } = await supabase
      .from('transactions')
      .select('total_amount, type, status');

    if (txErr) throw txErr;

    let totalDeposited = 0;
    let totalVolume = 0;
    let pendingDeposits = 0;

    allTx.forEach(t => {
      const amount = parseFloat(t.total_amount || 0);
      if (t.status === 'completed') {
        if (t.type === 'deposit') totalDeposited += amount;
        if (t.type === 'buy' || t.type === 'sell') totalVolume += amount;
      } else if (t.status === 'pending' && t.type === 'deposit') {
        pendingDeposits++;
      }
    });

    return apiSuccess(res, {
      users_count: usersCount || 0,
      total_deposited: totalDeposited,
      trading_volume: totalVolume,
      pending_deposits_count: pendingDeposits
    });
  } catch (err) {
    console.error('Admin stats error:', err);
    // Allow admin screen to authenticate even if database is momentarily paused or connecting
    return apiSuccess(res, {
      users_count: 0,
      total_deposited: 0,
      trading_volume: 0,
      pending_deposits_count: 0,
      warning: 'Database connecting or paused'
    });
  }
});

// ── GET /api/admin/users ──
router.get('/users', requireAdminKey, async (req, res) => {
  try {
    const { data: users, error } = await supabase
      .from('users')
      .select('id, email, full_name, created_at')
      .order('created_at', { ascending: false });

    if (error) throw error;

    // Fetch portfolios to enrich with balances
    const { data: portfolios } = await supabase
      .from('portfolios')
      .select('user_id, balance, total_deposited');

    const portMap = {};
    (portfolios || []).forEach(p => {
      portMap[p.user_id] = p;
    });

    const enriched = (users || []).map(u => ({
      id: u.id,
      email: u.email,
      full_name: u.full_name,
      created_at: u.created_at,
      balance: portMap[u.id]?.balance || 0,
      total_deposited: portMap[u.id]?.total_deposited || 0
    }));

    return apiSuccess(res, enriched);
  } catch (err) {
    console.error('Admin get users error:', err);
    return apiError(res, 500, 'Failed to fetch users list');
  }
});

// ── POST /api/admin/topup ──
router.post('/topup', requireAdminKey, async (req, res) => {
  try {
    const { email, amount, asset_symbol, note } = req.body;
    const cleanEmail = sanitize(email || '').trim().toLowerCase();
    const creditAmount = parseFloat(amount);

    if (!cleanEmail) {
      return apiError(res, 400, 'User email is required');
    }
    if (isNaN(creditAmount) || creditAmount <= 0) {
      return apiError(res, 400, 'A valid positive amount is required');
    }

    // 1. Find user by email
    const { data: user, error: userErr } = await supabase
      .from('users')
      .select('id, email, full_name')
      .eq('email', cleanEmail)
      .single();

    if (userErr || !user) {
      return apiError(res, 404, `User with email "${cleanEmail}" not found in system`);
    }

    // 2. Fetch or create user portfolio
    let { data: portfolio, error: portErr } = await supabase
      .from('portfolios')
      .select('id, balance, total_deposited')
      .eq('user_id', user.id)
      .single();

    let newBalance = creditAmount;
    let newDeposited = creditAmount;

    if (portErr || !portfolio) {
      const { data: newPort, error: createPortErr } = await supabase
        .from('portfolios')
        .insert({
          user_id: user.id,
          balance: creditAmount,
          total_deposited: creditAmount,
          last_updated: new Date().toISOString()
        })
        .select('*')
        .single();
      if (createPortErr) throw createPortErr;
      newBalance = newPort.balance;
      newDeposited = newPort.total_deposited;
    } else {
      newBalance = parseFloat(portfolio.balance || 0) + creditAmount;
      newDeposited = parseFloat(portfolio.total_deposited || 0) + creditAmount;

      const { error: updateErr } = await supabase
        .from('portfolios')
        .update({
          balance: newBalance,
          total_deposited: newDeposited,
          last_updated: new Date().toISOString()
        })
        .eq('user_id', user.id);

      if (updateErr) throw updateErr;
    }

    // 3. Insert transaction record for the user ledger
    const symbol = (asset_symbol || 'USD').toUpperCase();
    const txHash = `admin_topup_${Date.now()}`;

    const { data: txn, error: txError } = await supabase
      .from('transactions')
      .insert({
        user_id: user.id,
        type: 'deposit',
        asset_symbol: symbol,
        asset_id: symbol.toLowerCase(),
        asset_name: symbol === 'USD' ? 'Cash Balance' : `${symbol} Deposit`,
        total_amount: creditAmount,
        status: 'completed',
        tx_hash: txHash
      })
      .select('*')
      .single();

    if (txError) console.warn('Transaction record insert notice:', txError);

    return apiSuccess(res, {
      message: `Successfully credited $${creditAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })} to ${user.full_name || user.email}`,
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        new_balance: newBalance
      },
      transaction: txn
    });
  } catch (err) {
    console.error('Admin topup error:', err);
    return apiError(res, 500, err.message || 'Failed to process account top-up');
  }
});

export default router;
