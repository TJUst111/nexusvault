import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
const supabaseServiceKey = (process.env.SUPABASE_SERVICE_KEY || '').trim();

let supabase = null;
let usingDemo = false;

const isPlaceholder = (url, key) => {
  if (!url || !key) return true;
  return url.includes('your-project-id') || key.includes('your-service-role-key') || key.includes('placeholder');
};

if (!supabaseUrl || !supabaseServiceKey || isPlaceholder(supabaseUrl, supabaseServiceKey)) {
  console.warn('⚠ Missing or placeholder SUPABASE_URL / SUPABASE_SERVICE_KEY in .env');
  console.warn('  Running in DEMO MODE with in-memory data');
  console.warn('  Configure real keys in .env for production database');
  usingDemo = true;
} else {
  supabase = createClient(supabaseUrl, supabaseServiceKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}

export { supabase, usingDemo };
export default supabase;
