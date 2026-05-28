// ═══════════════════════════════════════
// NexusVault — User Profile & Settings Routes
// GET  /api/user/profile
// PUT  /api/user/profile
// PUT  /api/user/password
// GET  /api/user/settings
// PUT  /api/user/settings
// ═══════════════════════════════════════
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { requireAuth } from '../middleware/auth.js';
import supabase from '../config/database.js';
import { apiError, apiSuccess, sanitize, isValidEmail, validatePassword } from '../utils/helpers.js';

const router = Router();
router.use(requireAuth);

// ── GET /api/user/profile ──
router.get('/profile', async (req, res) => {
  try {
    const { data: user, error } = await supabase
      .from('users')
      .select('id, email, full_name, avatar_url, kyc_status, created_at')
      .eq('id', req.user.id)
      .single();

    if (error || !user) {
      return apiError(res, 404, 'User not found');
    }

    // Get settings
    const { data: settings } = await supabase
      .from('user_settings')
      .select('*')
      .eq('user_id', req.user.id)
      .single();

    return apiSuccess(res, { ...user, settings: settings || {} });
  } catch (err) {
    console.error('Profile fetch error:', err);
    return apiError(res, 500, 'Failed to fetch profile');
  }
});

// ── PUT /api/user/profile ──
router.put('/profile', async (req, res) => {
  try {
    const updates = {};

    if (req.body.full_name) {
      const name = sanitize(req.body.full_name);
      if (name.length < 2) return apiError(res, 400, 'Name must be at least 2 characters');
      updates.full_name = name;
    }

    if (req.body.email) {
      const email = sanitize(req.body.email).toLowerCase();
      if (!isValidEmail(email)) return apiError(res, 400, 'Invalid email format');

      // Check if email taken by another user
      const { data: existing } = await supabase
        .from('users')
        .select('id')
        .eq('email', email)
        .neq('id', req.user.id)
        .single();

      if (existing) return apiError(res, 409, 'Email already in use');
      updates.email = email;
    }

    if (req.body.avatar_url !== undefined) {
      updates.avatar_url = sanitize(req.body.avatar_url, 500);
    }

    if (Object.keys(updates).length === 0) {
      return apiError(res, 400, 'No valid fields to update');
    }

    const { data, error } = await supabase
      .from('users')
      .update(updates)
      .eq('id', req.user.id)
      .select('id, email, full_name, avatar_url, kyc_status')
      .single();

    if (error) throw error;

    return apiSuccess(res, data);
  } catch (err) {
    console.error('Profile update error:', err);
    return apiError(res, 500, 'Failed to update profile');
  }
});

// ── PUT /api/user/password ──
router.put('/password', async (req, res) => {
  try {
    const { current_password, new_password } = req.body;

    if (!current_password || !new_password) {
      return apiError(res, 400, 'Current and new passwords are required');
    }

    const pwCheck = validatePassword(new_password);
    if (!pwCheck.valid) {
      return apiError(res, 400, 'New password does not meet requirements', pwCheck.errors);
    }

    // Verify current password
    const { data: user } = await supabase
      .from('users')
      .select('hashed_password')
      .eq('id', req.user.id)
      .single();

    const valid = await bcrypt.compare(current_password, user.hashed_password);
    if (!valid) {
      return apiError(res, 401, 'Current password is incorrect');
    }

    // Update password
    const newHash = await bcrypt.hash(new_password, 12);
    await supabase
      .from('users')
      .update({ hashed_password: newHash })
      .eq('id', req.user.id);

    // Revoke all refresh tokens (force re-login on other devices)
    await supabase
      .from('refresh_tokens')
      .delete()
      .eq('user_id', req.user.id);

    return apiSuccess(res, { message: 'Password updated. Please log in again on other devices.' });
  } catch (err) {
    console.error('Password change error:', err);
    return apiError(res, 500, 'Failed to change password');
  }
});

// ── GET /api/user/settings ──
router.get('/settings', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('user_settings')
      .select('*')
      .eq('user_id', req.user.id)
      .single();

    if (error && error.code !== 'PGRST116') throw error;

    return apiSuccess(res, data || {
      currency: 'usd',
      notifications_email: true,
      notifications_price_alerts: true,
      notifications_portfolio: true,
      two_factor_enabled: false
    });
  } catch (err) {
    console.error('Settings fetch error:', err);
    return apiError(res, 500, 'Failed to fetch settings');
  }
});

// ── PUT /api/user/settings ──
router.put('/settings', async (req, res) => {
  try {
    const allowedFields = [
      'currency', 'notifications_email', 'notifications_price_alerts',
      'notifications_portfolio', 'two_factor_enabled'
    ];

    const updates = {};
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    }

    if (Object.keys(updates).length === 0) {
      return apiError(res, 400, 'No valid settings to update');
    }

    const { data, error } = await supabase
      .from('user_settings')
      .update(updates)
      .eq('user_id', req.user.id)
      .select()
      .single();

    if (error) throw error;

    return apiSuccess(res, data);
  } catch (err) {
    console.error('Settings update error:', err);
    return apiError(res, 500, 'Failed to update settings');
  }
});

export default router;
