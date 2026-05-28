// ═══════════════════════════════════════
// NexusVault — JWT Authentication Middleware
// ═══════════════════════════════════════
import jwt from 'jsonwebtoken';
import { apiError } from '../utils/helpers.js';
import { supabase, usingDemo } from '../config/database.js';

const JWT_SECRET = process.env.JWT_SECRET || 'nexusvault-dev-secret-change-in-production';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'nexusvault-dev-refresh-secret-change-in-production';

/**
 * Middleware: Verify JWT access token from Authorization header
 * Attaches req.user = { id, email } on success
 */
export async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return apiError(res, 401, 'Authentication required');
  }

  const token = authHeader.split(' ')[1];

  if (usingDemo) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      req.user = { id: decoded.sub, email: decoded.email };
      next();
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return apiError(res, 401, 'Token expired');
      }
      return apiError(res, 401, 'Invalid token');
    }
  } else {
    try {
      const { data: { user }, error } = await supabase.auth.getUser(token);
      if (error || !user) {
        return apiError(res, 401, 'Invalid token or session expired');
      }
      req.user = { id: user.id, email: user.email };
      next();
    } catch (err) {
      return apiError(res, 401, 'Authentication failed');
    }
  }
}

/**
 * Generate access token (short-lived: 15 minutes)
 */
export function generateAccessToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email },
    JWT_SECRET,
    { expiresIn: '15m' }
  );
}

/**
 * Generate refresh token (long-lived: 7 days)
 */
export function generateRefreshToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, type: 'refresh' },
    JWT_REFRESH_SECRET,
    { expiresIn: '7d' }
  );
}

/**
 * Verify refresh token
 */
export function verifyRefreshToken(token) {
  return jwt.verify(token, JWT_REFRESH_SECRET);
}

export default requireAuth;
