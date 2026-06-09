// ═══════════════════════════════════════
// Wininvest — In-Memory Demo Data Store
// Used when Supabase is not configured
// ═══════════════════════════════════════
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'wininvest-demo-secret-key-change-in-production';

// In-memory stores
export const users = new Map();
export const portfolios = new Map();
export const transactions = new Map();
export const watchlists = new Map();

// Create a default demo user
const demoUserId = 'demo-user-001';
const demoHash = bcrypt.hashSync('demo1234', 10);

users.set(demoUserId, {
  id: demoUserId,
  email: 'demo@wininvest.io',
  password_hash: demoHash,
  full_name: 'Demo Trader',
  settings: {
    notifications_email: true,
    notifications_price_alerts: true,
    notifications_portfolio: true
  },
  created_at: new Date().toISOString()
});

portfolios.set(demoUserId, {
  user_id: demoUserId,
  balance: 100000.00,
  total_invested: 0,
  holdings: [] // { asset_id, asset_symbol, asset_name, quantity, avg_buy_price }
});

transactions.set(demoUserId, []);
watchlists.set(demoUserId, []);

// ── Auth Functions ──
function generateTokens(user) {
  const accessToken = jwt.sign(
    { userId: user.id, email: user.email },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
  const refreshToken = jwt.sign(
    { userId: user.id, type: 'refresh' },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
  return { accessToken, refreshToken };
}

export function demoLogin(email, password) {
  for (const [id, user] of users) {
    if (user.email === email) {
      if (bcrypt.compareSync(password, user.password_hash)) {
        const tokens = generateTokens(user);
        return {
          ...tokens,
          user: { id: user.id, email: user.email, full_name: user.full_name }
        };
      }
      return null;
    }
  }
  return null;
}

export function demoRegister(email, password, full_name) {
  // Check existing
  for (const [, user] of users) {
    if (user.email === email) return null;
  }

  const id = 'user-' + Date.now();
  const hash = bcrypt.hashSync(password, 10);
  const user = { id, email, password_hash: hash, full_name, settings: {}, created_at: new Date().toISOString() };
  users.set(id, user);
  portfolios.set(id, { user_id: id, balance: 0.00, total_invested: 0, holdings: [] });
  transactions.set(id, []);
  watchlists.set(id, []);

  const tokens = generateTokens(user);
  return {
    ...tokens,
    user: { id, email, full_name }
  };
}

export function demoVerifyToken(token) {
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    return decoded;
  } catch {
    return null;
  }
}

export function demoRefreshToken(refreshToken) {
  const decoded = demoVerifyToken(refreshToken);
  if (!decoded || decoded.type !== 'refresh') return null;
  const user = users.get(decoded.userId);
  if (!user) return null;
  return generateTokens(user);
}

// ── Portfolio Functions ──
export function demoGetPortfolio(userId) {
  const p = portfolios.get(userId);
  if (!p) return null;

  let holdingsValue = 0;
  let totalCost = 0;
  p.holdings.forEach(h => {
    const val = h.quantity * (h.current_price || h.avg_buy_price);
    holdingsValue += val;
    totalCost += h.quantity * h.avg_buy_price;
  });

  return {
    balance: p.balance,
    holdings_value: holdingsValue,
    total_value: p.balance + holdingsValue,
    total_invested: totalCost,
    total_pnl: holdingsValue - totalCost,
    pnl_percentage: totalCost > 0 ? ((holdingsValue - totalCost) / totalCost) * 100 : 0,
    assets_count: p.holdings.length
  };
}

export function demoGetHoldings(userId) {
  const p = portfolios.get(userId);
  if (!p) return [];
  return p.holdings.map(h => ({
    ...h,
    current_price: h.current_price || h.avg_buy_price,
    current_value: h.quantity * (h.current_price || h.avg_buy_price),
    pnl: h.quantity * ((h.current_price || h.avg_buy_price) - h.avg_buy_price),
    pnl_percentage: h.avg_buy_price > 0 ? (((h.current_price || h.avg_buy_price) - h.avg_buy_price) / h.avg_buy_price) * 100 : 0
  }));
}

// ── Transaction Functions ──
export function demoCreateTransaction(userId, txn) {
  const p = portfolios.get(userId);
  if (!p) return { error: 'Portfolio not found' };

  const t = {
    id: 'txn-' + Date.now(),
    user_id: userId,
    type: txn.type,
    asset_id: txn.asset_id || null,
    asset_symbol: txn.asset_symbol || null,
    asset_name: txn.asset_name || null,
    quantity: txn.quantity || null,
    price_at_time: txn.quantity && txn.amount ? txn.amount / txn.quantity : null,
    total_amount: txn.amount,
    status: 'completed',
    created_at: new Date().toISOString()
  };

  if (txn.type === 'deposit') {
    p.balance += txn.amount;
  } else if (txn.type === 'withdraw') {
    if (p.balance < txn.amount) return { error: 'Insufficient balance' };
    p.balance -= txn.amount;
  } else if (txn.type === 'buy') {
    if (p.balance < txn.amount) return { error: 'Insufficient balance' };
    p.balance -= txn.amount;

    // Add or update holding
    const existing = p.holdings.find(h => h.asset_id === txn.asset_id);
    if (existing) {
      const totalCost = existing.avg_buy_price * existing.quantity + txn.amount;
      existing.quantity += txn.quantity;
      existing.avg_buy_price = totalCost / existing.quantity;
    } else {
      p.holdings.push({
        asset_id: txn.asset_id,
        asset_symbol: txn.asset_symbol,
        asset_name: txn.asset_name,
        quantity: txn.quantity,
        avg_buy_price: txn.amount / txn.quantity,
        current_price: txn.amount / txn.quantity
      });
    }
  } else if (txn.type === 'sell') {
    const existing = p.holdings.find(h => h.asset_id === txn.asset_id);
    if (!existing || existing.quantity < txn.quantity) return { error: 'Insufficient holdings' };
    existing.quantity -= txn.quantity;
    p.balance += txn.amount;
    if (existing.quantity <= 0) {
      p.holdings = p.holdings.filter(h => h.asset_id !== txn.asset_id);
    }
  }

  const txns = transactions.get(userId) || [];
  txns.unshift(t);
  transactions.set(userId, txns);

  return { success: true, transaction: t };
}

export function demoGetTransactions(userId, page = 1, limit = 15, type = '') {
  let txns = transactions.get(userId) || [];
  if (type) txns = txns.filter(t => t.type === type);

  const total = txns.length;
  const totalPages = Math.ceil(total / limit) || 1;
  const start = (page - 1) * limit;
  const paginated = txns.slice(start, start + limit);

  return {
    transactions: paginated,
    pagination: { page, limit, total, totalPages }
  };
}

// ── Watchlist Functions ──
export function demoGetWatchlist(userId) {
  return watchlists.get(userId) || [];
}

export function demoAddToWatchlist(userId, item) {
  const wl = watchlists.get(userId) || [];
  if (wl.find(w => w.asset_id === item.asset_id)) {
    return { error: 'Already in watchlist' };
  }
  wl.push({
    id: 'wl-' + Date.now(),
    user_id: userId,
    asset_id: item.asset_id,
    asset_symbol: item.asset_symbol,
    asset_name: item.asset_name,
    current_price: null,
    price_change_24h: null,
    created_at: new Date().toISOString()
  });
  watchlists.set(userId, wl);
  return { success: true };
}

export function demoRemoveFromWatchlist(userId, assetId) {
  const wl = watchlists.get(userId) || [];
  watchlists.set(userId, wl.filter(w => w.asset_id !== assetId));
  return { success: true };
}

// ── User Functions ──
export function demoGetUser(userId) {
  const user = users.get(userId);
  if (!user) return null;
  return { id: user.id, email: user.email, full_name: user.full_name, settings: user.settings, created_at: user.created_at };
}

export function demoUpdateUser(userId, updates) {
  const user = users.get(userId);
  if (!user) return null;
  if (updates.full_name) user.full_name = updates.full_name;
  if (updates.email) user.email = updates.email;
  return { id: user.id, email: user.email, full_name: user.full_name };
}

export function demoUpdatePassword(userId, currentPw, newPw) {
  const user = users.get(userId);
  if (!user) return { error: 'User not found' };
  if (!bcrypt.compareSync(currentPw, user.password_hash)) return { error: 'Current password is incorrect' };
  user.password_hash = bcrypt.hashSync(newPw, 10);
  return { success: true };
}

export function demoUpdateSettings(userId, settings) {
  const user = users.get(userId);
  if (!user) return null;
  user.settings = { ...user.settings, ...settings };
  return user.settings;
}

// ── In-Memory Deposit Functions ──
export function demoCreateDeposit(userId, dep) {
  const t = {
    id: 'txn-dep-' + Date.now(),
    user_id: userId,
    type: 'deposit',
    asset_symbol: dep.asset_symbol,
    asset_id: dep.asset_id,
    asset_name: dep.asset_name,
    quantity: dep.quantity ? parseFloat(dep.quantity) : null,
    price_at_time: dep.quantity ? parseFloat(dep.total_amount) / parseFloat(dep.quantity) : null,
    total_amount: parseFloat(dep.total_amount),
    status: 'pending',
    tx_hash: dep.tx_hash || null,
    created_at: new Date().toISOString()
  };

  const txns = transactions.get(userId) || [];
  txns.unshift(t);
  transactions.set(userId, txns);
  return t;
}

export function demoGetDeposits(userId) {
  const txns = transactions.get(userId) || [];
  return txns.filter(t => t.type === 'deposit');
}

export function demoGetAllDeposits() {
  const all = [];
  for (const [uid, txns] of transactions) {
    const user = users.get(uid);
    txns.forEach(t => {
      if (t.type === 'deposit') {
        all.push({
          ...t,
          users: user ? { email: user.email, full_name: user.full_name } : null
        });
      }
    });
  }
  return all;
}

export function demoApproveDeposit(id) {
  let foundTx = null;
  let targetUserId = null;

  for (const [uid, txns] of transactions) {
    const t = txns.find(tx => tx.id === id);
    if (t) {
      foundTx = t;
      targetUserId = uid;
      break;
    }
  }

  if (!foundTx) return { error: 'Deposit not found' };
  if (foundTx.status !== 'pending') return { error: 'Deposit already processed' };

  foundTx.status = 'completed';
  const p = portfolios.get(targetUserId);
  if (p) {
    p.balance += foundTx.total_amount;
    p.total_deposited = (p.total_deposited || 0) + foundTx.total_amount;
  }

  return { success: true, transaction: foundTx };
}

export function demoRejectDeposit(id) {
  let foundTx = null;

  for (const [, txns] of transactions) {
    const t = txns.find(tx => tx.id === id);
    if (t) {
      foundTx = t;
      break;
    }
  }

  if (!foundTx) return { error: 'Deposit not found' };
  if (foundTx.status !== 'pending') return { error: 'Deposit already processed' };

  foundTx.status = 'failed';
  return { success: true, transaction: foundTx };
}

