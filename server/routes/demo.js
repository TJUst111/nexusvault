// ═══════════════════════════════════════
// Wininvest — Demo Mode Routes
// Handles ALL API routes when Supabase
// is not configured (in-memory data)
// ═══════════════════════════════════════
import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  demoLogin, demoRegister, demoVerifyToken, demoRefreshToken,
  demoGetPortfolio, demoGetHoldings,
  demoCreateTransaction, demoGetTransactions,
  demoGetWatchlist, demoAddToWatchlist, demoRemoveFromWatchlist,
  demoGetUser, demoUpdateUser, demoUpdatePassword, demoUpdateSettings,
  demoCreateDeposit, demoGetDeposits, demoGetAllDeposits, demoApproveDeposit, demoRejectDeposit
} from '../config/demoData.js';
import { apiError, apiSuccess, sanitize, isValidEmail, validatePassword } from '../utils/helpers.js';
import { accrueInterestForUser } from '../utils/interest.js';
import { getSimplePrices } from '../services/coingecko.js';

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


const REFRESH_COOKIE = 'nv_refresh';
const COOKIE_OPTS = {
  httpOnly: true,
  secure: false,
  sameSite: 'lax',
  path: '/api/auth',
  maxAge: 7 * 24 * 60 * 60 * 1000
};

/**
 * Middleware to extract user from token in demo mode
 */
function demoAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return apiError(res, 401, 'Authentication required');
  }
  const token = authHeader.split(' ')[1];
  const decoded = demoVerifyToken(token);
  if (!decoded) {
    return apiError(res, 401, 'Invalid or expired token');
  }
  req.user = { id: decoded.userId, email: decoded.email };
  next();
}

function demoRequireAdminKey(req, res, next) {
  const adminKey = process.env.ADMIN_KEY || 'wininvest-admin-secret-key-change-me';
  let token = req.headers.authorization || req.query.admin_key;
  if (token && token.startsWith('Bearer ')) {
    token = token.split(' ')[1];
  }
  if (!token || token !== adminKey) {
    return apiError(res, 401, 'Unauthorized admin access');
  }
  next();
}

export function mountDemoRoutes(app) {
  const auth = Router();
  const portfolio = Router();
  const transactions = Router();
  const watchlist = Router();
  const user = Router();

  // ═══ AUTH ═══
  auth.post('/login', (req, res) => {
    const email = sanitize(req.body.email || '').toLowerCase();
    const password = req.body.password;

    if (!email || !password) return apiError(res, 400, 'Email and password are required');

    const result = demoLogin(email, password);
    if (!result) return apiError(res, 401, 'Invalid email or password');

    res.cookie(REFRESH_COOKIE, result.refreshToken, COOKIE_OPTS);
    return apiSuccess(res, { user: result.user, accessToken: result.accessToken });
  });

  auth.post('/register', (req, res) => {
    const email = sanitize(req.body.email || '').toLowerCase();
    const fullName = sanitize(req.body.full_name || req.body.fullName || '');
    const password = req.body.password;

    if (!email || !isValidEmail(email)) return apiError(res, 400, 'Valid email is required');
    if (!fullName || fullName.length < 2) return apiError(res, 400, 'Name required');
    const pwCheck = validatePassword(password);
    if (!pwCheck.valid) return apiError(res, 400, 'Weak password', pwCheck.errors);

    const result = demoRegister(email, password, fullName);
    if (!result) return apiError(res, 409, 'Email already registered');

    res.cookie(REFRESH_COOKIE, result.refreshToken, COOKIE_OPTS);
    return apiSuccess(res, { user: result.user, accessToken: result.accessToken }, 201);
  });

  auth.post('/refresh', (req, res) => {
    const token = req.cookies[REFRESH_COOKIE];
    if (!token) return apiError(res, 401, 'No refresh token');

    const result = demoRefreshToken(token);
    if (!result) {
      res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
      return apiError(res, 401, 'Invalid refresh token');
    }

    res.cookie(REFRESH_COOKIE, result.refreshToken, COOKIE_OPTS);
    // Get user from token
    const decoded = demoVerifyToken(result.accessToken);
    const userData = decoded ? demoGetUser(decoded.userId) : null;
    return apiSuccess(res, { accessToken: result.accessToken, user: userData });
  });

  auth.post('/logout', (req, res) => {
    res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
    return apiSuccess(res, { message: 'Logged out' });
  });

  // ═══ PORTFOLIO ═══
  portfolio.get('/', demoAuth, async (req, res) => {
    await accrueInterestForUser(req.user.id);
    const data = demoGetPortfolio(req.user.id);
    if (!data) return apiError(res, 404, 'Portfolio not found');

    const holdings = demoGetHoldings(req.user.id);
    if (holdings && holdings.length > 0) {
      const ids = holdings.map(h => h.asset_id).join(',');
      try {
        const prices = await getSimplePrices(ids);
        let holdingsValue = 0;
        let totalCost = 0;
        holdings.forEach(h => {
          const priceData = prices[h.asset_id];
          const currentPrice = priceData ? priceData.usd : h.avg_buy_price;
          holdingsValue += h.quantity * currentPrice;
          totalCost += h.quantity * h.avg_buy_price;
        });
        data.holdings_value = holdingsValue;
        data.total_value = data.balance + holdingsValue;
        data.total_pnl = holdingsValue - totalCost;
        data.pnl_percentage = totalCost > 0 ? (data.total_pnl / totalCost) * 100 : 0;
      } catch (err) {
        console.warn('Failed to enrich demo portfolio prices:', err);
      }
    }
    return apiSuccess(res, data);
  });

  portfolio.get('/holdings', demoAuth, async (req, res) => {
    await accrueInterestForUser(req.user.id);
    const holdings = demoGetHoldings(req.user.id);
    if (holdings && holdings.length > 0) {
      const ids = holdings.map(h => h.asset_id).join(',');
      try {
        const prices = await getSimplePrices(ids);
        const enriched = holdings.map(h => {
          const priceData = prices[h.asset_id];
          const currentPrice = priceData ? priceData.usd : h.avg_buy_price;
          const currentValue = currentPrice * h.quantity;
          const costBasis = h.avg_buy_price * h.quantity;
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
      } catch (err) {
        console.warn('Failed to enrich demo holdings prices:', err);
      }
    }
    return apiSuccess(res, holdings);
  });

  // ═══ TRANSACTIONS ═══
  transactions.get('/', demoAuth, async (req, res) => {
    await accrueInterestForUser(req.user.id);
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 15;
    const type = req.query.type || '';
    return apiSuccess(res, demoGetTransactions(req.user.id, page, limit, type));
  });

  transactions.post('/', demoAuth, (req, res) => {
    const { type, asset_id, asset_symbol, asset_name, quantity, amount } = req.body;
    if (!type) return apiError(res, 400, 'Transaction type required');
    if ((type === 'deposit' || type === 'withdraw') && (!amount || amount <= 0)) {
      return apiError(res, 400, 'Valid amount required');
    }
    if ((type === 'buy' || type === 'sell') && (!amount || amount <= 0 || !quantity || quantity <= 0)) {
      return apiError(res, 400, 'Valid amount and quantity required');
    }

    const result = demoCreateTransaction(req.user.id, { type, asset_id, asset_symbol, asset_name, quantity, amount });
    if (result.error) return apiError(res, 400, result.error);
    return apiSuccess(res, result.transaction, 201);
  });

  // ═══ WATCHLIST ═══
  watchlist.get('/', demoAuth, (req, res) => {
    return apiSuccess(res, demoGetWatchlist(req.user.id));
  });

  watchlist.post('/', demoAuth, (req, res) => {
    const { asset_id, asset_symbol, asset_name } = req.body;
    if (!asset_id) return apiError(res, 400, 'Asset ID required');
    const result = demoAddToWatchlist(req.user.id, { asset_id, asset_symbol, asset_name });
    if (result.error) return apiError(res, 409, result.error);
    return apiSuccess(res, { message: 'Added' }, 201);
  });

  watchlist.delete('/:assetId', demoAuth, (req, res) => {
    demoRemoveFromWatchlist(req.user.id, req.params.assetId);
    return apiSuccess(res, { message: 'Removed' });
  });

  // ═══ USER ═══
  user.get('/profile', demoAuth, (req, res) => {
    const data = demoGetUser(req.user.id);
    if (!data) return apiError(res, 404, 'User not found');
    return apiSuccess(res, data);
  });

  user.put('/profile', demoAuth, (req, res) => {
    const { full_name, email } = req.body;
    const data = demoUpdateUser(req.user.id, { full_name, email });
    if (!data) return apiError(res, 404, 'User not found');
    return apiSuccess(res, data);
  });

  user.put('/password', demoAuth, (req, res) => {
    const { current_password, new_password } = req.body;
    const result = demoUpdatePassword(req.user.id, current_password, new_password);
    if (result.error) return apiError(res, 400, result.error);
    return apiSuccess(res, { message: 'Password updated' });
  });

  user.put('/settings', demoAuth, (req, res) => {
    const result = demoUpdateSettings(req.user.id, req.body);
    return apiSuccess(res, result);
  });

  // ═══ PAYMENTS ═══
  const payments = Router();
  
  payments.get('/methods', (req, res) => {
    try {
      const data = fs.readFileSync(CONFIG_PATH, 'utf8');
      const methods = JSON.parse(data).methods || [];
      return apiSuccess(res, methods.filter(m => m.enabled));
    } catch (err) {
      return apiError(res, 500, 'Failed to fetch methods');
    }
  });

  payments.post('/deposit', demoAuth, (req, res) => {
    const { method_id, amount_usd, quantity, tx_hash } = req.body;
    if (!method_id || !amount_usd || parseFloat(amount_usd) <= 0) {
      return apiError(res, 400, 'Invalid deposit input');
    }
    
    // Find method details
    try {
      const data = fs.readFileSync(CONFIG_PATH, 'utf8');
      const methods = JSON.parse(data).methods || [];
      const method = methods.find(m => m.id === method_id.toLowerCase() && m.enabled);
      if (!method) return apiError(res, 400, 'Invalid method');

      const deposit = demoCreateDeposit(req.user.id, {
        asset_symbol: method.symbol,
        asset_id: method.id,
        asset_name: method.name,
        quantity,
        total_amount: amount_usd,
        tx_hash
      });
      return apiSuccess(res, { message: 'Deposit created', transaction: deposit }, 201);
    } catch (err) {
      return apiError(res, 500, 'Error processing deposit');
    }
  });

  payments.get('/deposits', demoAuth, (req, res) => {
    return apiSuccess(res, demoGetDeposits(req.user.id));
  });

  // ═══ ADMIN ═══
  const admin = Router();

  admin.get('/payment-methods', demoRequireAdminKey, (req, res) => {
    try {
      const data = fs.readFileSync(CONFIG_PATH, 'utf8');
      return apiSuccess(res, JSON.parse(data).methods || []);
    } catch (err) {
      return apiError(res, 500, 'Failed to fetch payment methods');
    }
  });

  admin.put('/payment-methods', demoRequireAdminKey, (req, res) => {
    try {
      const { methods } = req.body;
      if (!Array.isArray(methods)) return apiError(res, 400, 'Invalid array');
      fs.writeFileSync(CONFIG_PATH, JSON.stringify({ methods }, null, 2), 'utf8');
      return apiSuccess(res, { message: 'Updated', methods });
    } catch (err) {
      return apiError(res, 500, 'Failed to update');
    }
  });

  admin.get('/deposits', demoRequireAdminKey, (req, res) => {
    return apiSuccess(res, demoGetAllDeposits());
  });

  admin.put('/deposits/:id/approve', demoRequireAdminKey, (req, res) => {
    const result = demoApproveDeposit(req.params.id);
    if (result.error) return apiError(res, 400, result.error);
    return apiSuccess(res, { message: 'Deposit approved', transaction: result.transaction });
  });

  admin.put('/deposits/:id/reject', demoRequireAdminKey, (req, res) => {
    const result = demoRejectDeposit(req.params.id);
    if (result.error) return apiError(res, 400, result.error);
    return apiSuccess(res, { message: 'Deposit rejected', transaction: result.transaction });
  });

  admin.get('/stats', demoRequireAdminKey, (req, res) => {
    const allDeps = demoGetAllDeposits();
    let totalDeposited = 0;
    let pendingDeps = 0;
    allDeps.forEach(d => {
      if (d.status === 'completed') totalDeposited += d.total_amount;
      else if (d.status === 'pending') pendingDeps++;
    });

    return apiSuccess(res, {
      users_count: 2,
      total_deposited: totalDeposited,
      trading_volume: 15320.00,
      pending_deposits_count: pendingDeps
    });
  });

  admin.get('/users', demoRequireAdminKey, (req, res) => {
    return apiSuccess(res, [
      { id: 'usr_demo_1', email: 'demo@wininvest.io', full_name: 'Demo Trader', balance: 100000, total_deposited: 100000, created_at: new Date().toISOString() },
      { id: 'usr_demo_2', email: 'test@trader.io', full_name: 'Test Trader', balance: 50000, total_deposited: 50000, created_at: new Date().toISOString() }
    ]);
  });

  admin.post('/topup', demoRequireAdminKey, (req, res) => {
    const { email, amount } = req.body;
    const creditAmount = parseFloat(amount || 0);
    return apiSuccess(res, {
      message: `Successfully credited $${creditAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })} to ${email}`,
      user: { email, new_balance: 100000 + creditAmount }
    });
  });

  // Mount all demo routes
  app.use('/api/auth', auth);
  app.use('/api/portfolio', portfolio);
  app.use('/api/transactions', transactions);
  app.use('/api/watchlist', watchlist);
  app.use('/api/user', user);
  app.use('/api/payments', payments);
  app.use('/api/admin', admin);
}
