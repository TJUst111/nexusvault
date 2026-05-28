-- ═══════════════════════════════════════
-- NexusVault Database Schema
-- Run this in Supabase SQL Editor
-- ═══════════════════════════════════════

-- Users
CREATE TABLE IF NOT EXISTS users (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  full_name VARCHAR(255) NOT NULL,
  hashed_password VARCHAR(255), -- Nullable for Supabase Auth users
  avatar_url TEXT,
  kyc_status VARCHAR(20) DEFAULT 'pending' CHECK (kyc_status IN ('pending','verified','rejected')),
  is_verified BOOLEAN DEFAULT false,
  verification_token VARCHAR(255),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Refresh tokens for JWT rotation
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
  token_hash VARCHAR(255) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Portfolios (one per user, tracks cash balance)
CREATE TABLE IF NOT EXISTS portfolios (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE UNIQUE NOT NULL,
  balance DECIMAL(18,2) DEFAULT 0,
  total_deposited DECIMAL(18,2) DEFAULT 0,
  last_updated TIMESTAMPTZ DEFAULT NOW()
);

-- Holdings (user's crypto positions)
CREATE TABLE IF NOT EXISTS holdings (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
  asset_symbol VARCHAR(20) NOT NULL,
  asset_id VARCHAR(100) NOT NULL,
  asset_name VARCHAR(100),
  quantity DECIMAL(18,8) DEFAULT 0,
  avg_buy_price DECIMAL(18,2) DEFAULT 0,
  UNIQUE(user_id, asset_symbol)
);

-- Transaction ledger
CREATE TABLE IF NOT EXISTS transactions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
  type VARCHAR(20) NOT NULL CHECK (type IN ('buy','sell','deposit','withdraw')),
  asset_symbol VARCHAR(20),
  asset_id VARCHAR(100),
  asset_name VARCHAR(100),
  quantity DECIMAL(18,8),
  price_at_time DECIMAL(18,2),
  total_amount DECIMAL(18,2) NOT NULL,
  status VARCHAR(20) DEFAULT 'completed' CHECK (status IN ('pending','completed','failed','cancelled')),
  tx_hash VARCHAR(255),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Watchlist
CREATE TABLE IF NOT EXISTS watchlist (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
  asset_symbol VARCHAR(20) NOT NULL,
  asset_id VARCHAR(100) NOT NULL,
  asset_name VARCHAR(100),
  added_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, asset_symbol)
);

-- User settings / preferences
CREATE TABLE IF NOT EXISTS user_settings (
  user_id UUID REFERENCES users(id) ON DELETE CASCADE PRIMARY KEY,
  currency VARCHAR(10) DEFAULT 'usd',
  notifications_email BOOLEAN DEFAULT true,
  notifications_price_alerts BOOLEAN DEFAULT true,
  notifications_portfolio BOOLEAN DEFAULT true,
  two_factor_enabled BOOLEAN DEFAULT false
);

-- ═══════════════════════════════════════
-- Indexes for query performance
-- ═══════════════════════════════════════
CREATE INDEX IF NOT EXISTS idx_holdings_user ON holdings(user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_created ON transactions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(user_id, type);
CREATE INDEX IF NOT EXISTS idx_watchlist_user ON watchlist(user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id);

-- ═══════════════════════════════════════
-- Auto-update timestamp trigger
-- ═══════════════════════════════════════
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
