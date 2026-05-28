// ═══════════════════════════════════════
// NexusVault — Server Utility Helpers
// ═══════════════════════════════════════

/**
 * Validate email format
 */
export function isValidEmail(email) {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(String(email).toLowerCase());
}

/**
 * Validate password strength
 * Returns { valid: boolean, errors: string[] }
 */
export function validatePassword(password) {
  const errors = [];
  if (!password || password.length < 8) errors.push('Password must be at least 8 characters');
  if (!/[A-Z]/.test(password)) errors.push('Password must contain an uppercase letter');
  if (!/[a-z]/.test(password)) errors.push('Password must contain a lowercase letter');
  if (!/[0-9]/.test(password)) errors.push('Password must contain a number');
  return { valid: errors.length === 0, errors };
}

/**
 * Sanitize string input (trim + limit length)
 */
export function sanitize(str, maxLength = 255) {
  if (typeof str !== 'string') return '';
  return str.trim().slice(0, maxLength);
}

/**
 * Standard API error response
 */
export function apiError(res, status, message, details = null) {
  const body = { error: true, message };
  if (details) body.details = details;
  return res.status(status).json(body);
}

/**
 * Standard API success response
 */
export function apiSuccess(res, data, status = 200) {
  return res.status(status).json({ error: false, data });
}

/**
 * Parse pagination params from query string
 */
export function parsePagination(query) {
  const page = Math.max(1, parseInt(query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit) || 25));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}
