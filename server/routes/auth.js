// ═══════════════════════════════════════
// Wininvest — Auth Routes
// POST /api/auth/register
// POST /api/auth/login
// POST /api/auth/refresh
// POST /api/auth/logout
// ═══════════════════════════════════════
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { supabase, usingDemo } from '../config/database.js';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { isValidEmail, validatePassword, sanitize, apiError, apiSuccess } from '../utils/helpers.js';

const router = Router();
const REFRESH_COOKIE = 'nv_refresh';
const COOKIE_OPTS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/api/auth',
  maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
};

// ── POST /api/auth/register ──
router.post('/register', authLimiter, async (req, res) => {
  if (!usingDemo) {
    try {
      const email = sanitize(req.body.email).toLowerCase();
      const fullName = sanitize(req.body.full_name || req.body.fullName);
      const password = req.body.password;

      if (!email || !isValidEmail(email)) {
        return apiError(res, 400, 'Valid email is required');
      }
      if (!fullName || fullName.length < 2) {
        return apiError(res, 400, 'Full name is required (min 2 characters)');
      }
      if (!password || password.length < 6) {
        return apiError(res, 400, 'Password must be at least 6 characters');
      }

      const { data, error } = await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName }
      });

      if (error) {
        const msg = error.message || 'Registration failed';
        if (msg.toLowerCase().includes('already been registered') || msg.toLowerCase().includes('already exists') || error.code === 'email_exists') {
          return apiError(res, 409, 'An account with this email already exists');
        }
        return apiError(res, error.status || 400, msg);
      }

      return apiSuccess(res, {
        user: {
          id: data.user.id,
          email: data.user.email,
          full_name: fullName
        }
      }, 201);
    } catch (err) {
      console.error('Supabase register error:', err);
      return apiError(res, 500, 'Registration failed. Please try again.');
    }
  }
  try {
    const email = sanitize(req.body.email).toLowerCase();
    const fullName = sanitize(req.body.full_name || req.body.fullName);
    const password = req.body.password;

    // Validate inputs
    if (!email || !isValidEmail(email)) {
      return apiError(res, 400, 'Valid email is required');
    }
    if (!fullName || fullName.length < 2) {
      return apiError(res, 400, 'Full name is required (min 2 characters)');
    }
    const pwCheck = validatePassword(password);
    if (!pwCheck.valid) {
      return apiError(res, 400, 'Password does not meet requirements', pwCheck.errors);
    }

    // Check if email exists
    const { data: existing } = await supabase
      .from('users')
      .select('id')
      .eq('email', email)
      .single();

    if (existing) {
      return apiError(res, 409, 'An account with this email already exists');
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Create verification token
    const verificationToken = crypto.randomBytes(32).toString('hex');

    // Create user (unverified by default)
    const { data: user, error: userError } = await supabase
      .from('users')
      .insert({ 
        email, 
        full_name: fullName, 
        hashed_password: hashedPassword,
        is_verified: false,
        verification_token: verificationToken
      })
      .select('id, email, full_name, created_at')
      .single();

    if (userError) throw userError;

    // Create portfolio for user
    await supabase.from('portfolios').insert({ user_id: user.id, balance: 0 });

    // Create default settings
    await supabase.from('user_settings').insert({ user_id: user.id });

    // Generate verification link
    const verificationLink = `${req.protocol}://${req.get('host')}/api/auth/verify?token=${verificationToken}`;
    console.log(`\n📧 EMAIL VERIFICATION LINK FOR ${email}:\n   ${verificationLink}\n`);

    // Send email using Resend API if API key is provided
    if (process.env.RESEND_API_KEY) {
      try {
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${process.env.RESEND_API_KEY}`
          },
          body: JSON.stringify({
            from: 'Wininvest <noreply@wininvest.io>',
            to: [email],
            subject: 'Verify your Wininvest Account',
            html: `<p>Welcome to Wininvest, ${fullName}!</p>
                   <p>Please click the link below to verify your email address and activate your account:</p>
                   <p><a href="${verificationLink}">${verificationLink}</a></p>`
          })
        });
      } catch (emailErr) {
        console.error('Failed to send verification email via Resend:', emailErr);
      }
    }

    return apiSuccess(res, {
      message: 'Registration successful! Please check your email to verify your account.',
      requiresVerification: true
    }, 201);
  } catch (err) {
    console.error('Register error:', err);
    return apiError(res, 500, 'Registration failed');
  }
});

// ── GET /api/auth/verify ──
router.get('/verify', async (req, res) => {
  if (!usingDemo) {
    return res.status(400).send('<h3>Error</h3><p>Authentication is managed directly via Supabase Auth.</p>');
  }
  try {
    const { token } = req.query;
    if (!token) {
      return res.status(400).send('<h3>Error</h3><p>Verification token is required</p>');
    }

    // Find user with token
    const { data: user, error: findError } = await supabase
      .from('users')
      .select('id')
      .eq('verification_token', token)
      .single();

    if (!user || findError) {
      return res.status(400).send('<h3>Verification Failed</h3><p>Invalid or expired verification token.</p>');
    }

    // Update user to verified and clear the token
    const { error: updateError } = await supabase
      .from('users')
      .update({ is_verified: true, verification_token: null })
      .eq('id', user.id);

    if (updateError) throw updateError;

    // Redirect to login screen with verified status
    return res.redirect('/login?verified=true');
  } catch (err) {
    console.error('Verify error:', err);
    return res.status(500).send('<h3>Error</h3><p>Verification failed</p>');
  }
});

// ── POST /api/auth/login ──
router.post('/login', authLimiter, async (req, res) => {
  if (!usingDemo) {
    return apiError(res, 400, 'Authentication is managed directly via Supabase Auth.');
  }
  try {
    const email = sanitize(req.body.email).toLowerCase();
    const password = req.body.password;

    if (!email || !password) {
      return apiError(res, 400, 'Email and password are required');
    }

    // Find user
    const { data: user, error } = await supabase
      .from('users')
      .select('id, email, full_name, hashed_password, avatar_url, kyc_status, is_verified, created_at')
      .eq('email', email)
      .single();

    if (!user || error) {
      return apiError(res, 401, 'Invalid email or password');
    }

    // Verify password
    const validPassword = await bcrypt.compare(password, user.hashed_password);
    if (!validPassword) {
      return apiError(res, 401, 'Invalid email or password');
    }

    // Check if user is verified
    if (!user.is_verified) {
      return apiError(res, 403, 'Please verify your email address before logging in.');
    }

    // Generate tokens
    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    // Store refresh token hash
    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    await supabase.from('refresh_tokens').insert({
      user_id: user.id,
      token_hash: tokenHash,
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
    });

    // Set refresh cookie
    res.cookie(REFRESH_COOKIE, refreshToken, COOKIE_OPTS);

    return apiSuccess(res, {
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        avatar_url: user.avatar_url,
        kyc_status: user.kyc_status
      },
      accessToken
    });
  } catch (err) {
    console.error('Login error:', err);
    return apiError(res, 500, 'Login failed');
  }
});

// ── POST /api/auth/refresh ──
router.post('/refresh', async (req, res) => {
  if (!usingDemo) {
    return apiError(res, 400, 'Authentication is managed directly via Supabase Auth.');
  }
  try {
    const token = req.cookies[REFRESH_COOKIE];
    if (!token) {
      return apiError(res, 401, 'No refresh token');
    }

    // Verify JWT signature
    let decoded;
    try {
      decoded = verifyRefreshToken(token);
    } catch {
      res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
      return apiError(res, 401, 'Invalid refresh token');
    }

    // Verify token exists in DB
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const { data: storedToken } = await supabase
      .from('refresh_tokens')
      .select('id, user_id')
      .eq('token_hash', tokenHash)
      .gt('expires_at', new Date().toISOString())
      .single();

    if (!storedToken) {
      res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
      return apiError(res, 401, 'Refresh token revoked or expired');
    }

    // Delete old token (rotation)
    await supabase.from('refresh_tokens').delete().eq('id', storedToken.id);

    // Get user
    const { data: user } = await supabase
      .from('users')
      .select('id, email, full_name, avatar_url')
      .eq('id', storedToken.user_id)
      .single();

    if (!user) {
      return apiError(res, 401, 'User not found');
    }

    // Issue new tokens
    const newAccessToken = generateAccessToken(user);
    const newRefreshToken = generateRefreshToken(user);

    const newHash = crypto.createHash('sha256').update(newRefreshToken).digest('hex');
    await supabase.from('refresh_tokens').insert({
      user_id: user.id,
      token_hash: newHash,
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
    });

    res.cookie(REFRESH_COOKIE, newRefreshToken, COOKIE_OPTS);

    return apiSuccess(res, {
      user: { id: user.id, email: user.email, full_name: user.full_name, avatar_url: user.avatar_url },
      accessToken: newAccessToken
    });
  } catch (err) {
    console.error('Refresh error:', err);
    return apiError(res, 500, 'Token refresh failed');
  }
});

// ── POST /api/auth/logout ──
router.post('/logout', async (req, res) => {
  if (!usingDemo) {
    return apiError(res, 400, 'Authentication is managed directly via Supabase Auth.');
  }
  try {
    const token = req.cookies[REFRESH_COOKIE];
    if (token) {
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      await supabase.from('refresh_tokens').delete().eq('token_hash', tokenHash);
    }
    res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
    return apiSuccess(res, { message: 'Logged out' });
  } catch (err) {
    console.error('Logout error:', err);
    res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
    return apiSuccess(res, { message: 'Logged out' });
  }
});

export default router;
