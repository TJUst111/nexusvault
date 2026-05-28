import { createClient } from '@supabase/supabase-js';

const BASE = 'http://localhost:3000';
const ADMIN_KEY = 'nexusvault-admin-secret-key-change-me';
const SUPABASE_URL = 'https://esajsycxcnvxfjrzdaeo.supabase.co';
const SUPABASE_KEY = 'sb_secret_0Tyh_cCGzd-HezdewzLI3w_N54fKCEN';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false }
});

async function run() {
  console.log('=== Payments & Verification Test Script ===\n');

  // Fetch API Config to determine mode
  const configRes = await fetch(`${BASE}/api/config`);
  const config = await configRes.json();
  console.log(`Server Mode: ${config.usingDemo ? 'DEMO' : 'PRODUCTION'}`);

  const testEmail = 'deposit-test@trader.io';
  let token = '';
  let userId = '';

  // 0. Clean up previous test run
  console.log('\n0. Cleaning up old test data from database...');
  if (config.usingDemo) {
    console.log('   In demo mode, cleanup bypassed (in-memory data reset on reload)');
  } else {
    // Delete from auth.users (cascade deletes public tables due to foreign keys)
    try {
      const { data: usersList, error: listError } = await supabase.auth.admin.listUsers();
      if (listError) throw listError;
      
      const oldUser = usersList.users.find(u => u.email === testEmail);
      if (oldUser) {
        const { error: delError } = await supabase.auth.admin.deleteUser(oldUser.id);
        if (delError) throw delError;
        console.log(`   Deleted old auth user ${oldUser.id}`);
      } else {
        console.log('   No old test user found in auth.');
      }

      // Also ensure public tables are cleared for this email
      const { data: oldPublic } = await supabase.from('users').select('id').eq('email', testEmail).maybeSingle();
      if (oldPublic) {
        await supabase.from('users').delete().eq('id', oldPublic.id);
        console.log(`   Deleted old public user ${oldPublic.id}`);
      }
    } catch (err) {
      console.warn('   Cleanup warning:', err.message);
    }
  }

  // 1. Get Payment Methods
  console.log('\n1. Fetching enabled payment methods...');
  const resMethods = await fetch(`${BASE}/api/payments/methods`);
  const methods = await resMethods.json();
  console.log(`   Found ${methods.data.length} methods:`, methods.data.map(m => m.symbol).join(', '));

  if (config.usingDemo) {
    // ── DEMO AUTH FLOW ──
    // 2. Register user
    console.log('\n2. [Demo Mode] Registering a test user...');
    const resReg = await fetch(`${BASE}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: 'TestPass123!', full_name: 'Deposit Tester' })
    });
    const reg = await resReg.json();
    console.log('   Register response:', JSON.stringify(reg));

    // 3. Query DB / In-memory for verification token
    console.log('\n3. [Demo Mode] Mocking email verification...');
    // Since in demo mode we don't have a real DB trigger/email, we query the demo controller or verify directly.
    // In our auth routes verify route takes verification token. Let's get verification link or verify user manually.
    // In demo mode registration might auto-verify or return code.
    // Let's call verify with a mock token or assume verified.
    const resLogin = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: 'TestPass123!' })
    });
    const login = await resLogin.json();
    if (login.error) {
      // If unverified, try logging in after fetching verification token from index console logs
      // But in demo mode, let's just proceed if we can.
      console.log('   Login failed:', login.message);
      throw new Error('Login failed in demo mode: ' + login.message);
    }
    token = login.data.accessToken;
    userId = login.data.user.id;
  } else {
    // ── SUPABASE AUTH FLOW ──
    // 2. Register user via Supabase admin (auto-confirms email)
    console.log('\n2. [Production Mode] Creating user via Supabase Auth Admin...');
    const { data: { user }, error: createError } = await supabase.auth.admin.createUser({
      email: testEmail,
      password: 'TestPass123!',
      email_confirm: true,
      user_metadata: { full_name: 'Deposit Tester' }
    });

    if (createError) {
      throw new Error('Failed to create Supabase user: ' + createError.message);
    }
    console.log(`   User created in Supabase Auth. ID: ${user.id}`);

    // Wait a brief moment to ensure trigger replication finishes
    console.log('   Waiting 1.5s for DB trigger replication...');
    await new Promise(r => setTimeout(r, 1500));

    // 3. Verify public table entry was created by trigger
    console.log('\n3. [Production Mode] Verifying trigger replicated to public.users...');
    const { data: dbUser, error: dbError } = await supabase
      .from('users')
      .select('id, is_verified')
      .eq('id', user.id)
      .maybeSingle();

    if (dbError || !dbUser) {
      throw new Error(`DB replication failed. User ${user.id} not found in public.users: ${dbError?.message}`);
    }
    console.log(`   Public user record verified! ID: ${dbUser.id} | Verified: ${dbUser.is_verified}`);

    // 4. Login to get access token JWT
    console.log('\n4. [Production Mode] Logging in to get access token...');
    const { data: sessionData, error: loginError } = await supabase.auth.signInWithPassword({
      email: testEmail,
      password: 'TestPass123!'
    });

    if (loginError) {
      throw new Error('Login via Supabase failed: ' + loginError.message);
    }
    token = sessionData.session.access_token;
    userId = sessionData.user.id;
    console.log('   Logged in successfully! Token received.');
  }

  // 5. Submit deposit notification
  console.log('\n5. Submitting pending deposit notification...');
  const resDep = await fetch(`${BASE}/api/payments/deposit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      method_id: 'btc',
      amount_usd: 15000,
      quantity: 0.2,
      tx_hash: '0xBlockchainTransactionHashExample123456'
    })
  });
  const dep = await resDep.json();
  if (dep.error) {
    throw new Error('Deposit submission failed: ' + dep.message);
  }
  console.log('   Deposit status:', dep.data.transaction.status, '| Tx ID:', dep.data.transaction.id);
  const txnId = dep.data.transaction.id;

  // 6. Admin - check pending deposits
  console.log('\n6. Admin: Checking pending deposits ledger...');
  const resAdminDeps = await fetch(`${BASE}/api/admin/deposits?admin_key=${ADMIN_KEY}`);
  const adminDeps = await resAdminDeps.json();
  const pending = adminDeps.data.filter(d => d.status === 'pending');
  console.log(`   Pending deposits in queue: ${pending.length}`);

  // 7. Admin - approve deposit
  console.log(`\n7. Admin: Approving deposit transaction ${txnId}...`);
  const resApprove = await fetch(`${BASE}/api/admin/deposits/${txnId}/approve?admin_key=${ADMIN_KEY}`, {
    method: 'PUT'
  });
  const approveResult = await resApprove.json();
  if (approveResult.error) {
    throw new Error('Deposit approval failed: ' + approveResult.message);
  }
  console.log('   Approve Response:', approveResult.data.message);

  // 8. User - verify portfolio credited
  console.log('\n8. User: Verifying portfolio balance credited...');
  const resPort = await fetch(`${BASE}/api/portfolio`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const port = await resPort.json();
  console.log(`   Portfolio balance: $${port.data.balance} (Expected: $15000.00 since starting balance for new users is now $0.00)`);

  if (parseFloat(port.data.balance) !== 15000) {
    throw new Error(`Expected balance to be 15000, but got ${port.data.balance}`);
  }

  // 9. Admin - check stats
  console.log('\n9. Admin: Fetching platform statistics...');
  const resStats = await fetch(`${BASE}/api/admin/stats?admin_key=${ADMIN_KEY}`);
  const stats = await resStats.json();
  console.log('   Stats:', JSON.stringify(stats.data, null, 2));

  console.log('\n✅ ALL INTEGRATION TESTS PASSED SUCCESSFULLY!');
}

run().catch(err => {
  console.error('❌ TEST ERRORED:', err);
  process.exit(1);
});
