// ═══════════════════════════════════════
// NexusVault — Rate Limiting Middleware
// ═══════════════════════════════════════
import rateLimit from 'express-rate-limit';

/**
 * General API rate limit: 100 requests per 15 minutes
 */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: true, message: 'Too many requests, please try again later' }
});

/**
 * Auth rate limit: 10 attempts per 15 minutes (stricter)
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: true, message: 'Too many login attempts, please try again later' }
});

/**
 * Market data rate limit: 30 requests per minute
 */
export const marketLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: true, message: 'Rate limit exceeded for market data' }
});
