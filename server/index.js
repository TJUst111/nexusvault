// ═══════════════════════════════════════
// Wininvest — Express Server Entry Point
// ═══════════════════════════════════════
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

import { usingDemo } from './config/database.js';
import { apiLimiter } from './middleware/rateLimit.js';
import marketRoutes from './routes/market.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const app = express();
const PORT = process.env.PORT || 3000;

// ── Security & Parsing ──
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false
}));
app.use(cors({
  origin: true,
  credentials: true
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// ── Rate Limiting ──
app.use('/api/', apiLimiter);

// ── Market routes (always available — no auth required for public data) ──
app.use('/api/market', marketRoutes);

// ── Config route (tells the client whether to run in demo mode and gives Supabase details) ──
app.get('/api/config', (req, res) => {
  res.json({
    usingDemo,
    supabaseUrl: process.env.SUPABASE_URL || '',
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY || ''
  });
});

// ── Auth-dependent Routes: Demo or Supabase ──
if (usingDemo) {
  // Import and mount demo routes (in-memory data)
  const { mountDemoRoutes } = await import('./routes/demo.js');
  mountDemoRoutes(app);
  console.log('  ✓ Demo mode routes mounted');
} else {
  // Mount real Supabase-backed routes
  const authRoutes = (await import('./routes/auth.js')).default;
  const portfolioRoutes = (await import('./routes/portfolio.js')).default;
  const transactionRoutes = (await import('./routes/transactions.js')).default;
  const watchlistRoutes = (await import('./routes/watchlist.js')).default;
  const userRoutes = (await import('./routes/user.js')).default;
  const paymentsRoutes = (await import('./routes/payments.js')).default;
  const adminRoutes = (await import('./routes/admin.js')).default;

  app.use('/api/auth', authRoutes);
  app.use('/api/portfolio', portfolioRoutes);
  app.use('/api/transactions', transactionRoutes);
  app.use('/api/watchlist', watchlistRoutes);
  app.use('/api/user', userRoutes);
  app.use('/api/payments', paymentsRoutes);
  app.use('/api/admin', adminRoutes);
  console.log('  ✓ Supabase production routes mounted');
}

// ── Static Files (serves frontend) ──
app.use(express.static(ROOT, {
  extensions: ['html'],
  index: 'index.html'
}));

// ── SPA Fallback for HTML pages ──
const htmlPages = ['index', 'login', 'register', 'dashboard', 'reset-password'];
htmlPages.forEach(page => {
  app.get(`/${page}`, (req, res) => {
    res.sendFile(path.join(ROOT, `${page}.html`));
  });
});

// ── 404 Handler ──
app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: true, message: 'API endpoint not found' });
  }
  res.status(404).sendFile(path.join(ROOT, 'index.html'));
});

// ── Error Handler ──
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({
    error: true,
    message: process.env.NODE_ENV === 'production'
      ? 'Internal server error'
      : err.message
  });
});

// ── Start Server ──
if (!process.env.VERCEL && !process.env.NETLIFY && !process.env.AWS_LAMBDA_FUNCTION_NAME) {
  app.listen(PORT, () => {
    console.log(`
    ╔══════════════════════════════════════╗
    ║     Wininvest Server Running        ║
    ║     http://localhost:${PORT}            ║
    ║     Mode: ${usingDemo ? 'DEMO (in-memory)' : 'Production'}       ║
    ╚══════════════════════════════════════╝
    `);
    if (usingDemo) {
      console.log('  📧 Demo Login: demo@wininvest.io / demo1234');
      console.log('  💰 Starting balance: $100,000.00\n');
    }
  });
}

export default app;
