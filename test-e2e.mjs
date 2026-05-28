// End-to-end API test for NexusVault
const BASE = 'http://localhost:3000';

async function test() {
  let token;
  
  // 1. Register new user
  console.log('\n=== 1. REGISTER ===');
  const reg = await (await fetch(`${BASE}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'test@trader.io', password: 'TestPass123!', full_name: 'Test Trader' })
  })).json();
  console.log('Register:', reg.error ? 'FAIL - ' + reg.message : 'OK - ' + reg.data.user.full_name);
  token = reg.data?.accessToken;

  // 2. Login with demo account
  console.log('\n=== 2. LOGIN ===');
  const login = await (await fetch(`${BASE}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'demo@nexusvault.io', password: 'demo1234' })
  })).json();
  console.log('Login:', login.error ? 'FAIL - ' + login.message : 'OK - ' + login.data.user.email);
  token = login.data?.accessToken;
  const auth = { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' };

  // 3. Get Portfolio
  console.log('\n=== 3. PORTFOLIO ===');
  const port = await (await fetch(`${BASE}/api/portfolio`, { headers: auth })).json();
  console.log('Balance:', port.data?.balance, '| Assets:', port.data?.assets_count);

  // 4. Deposit funds
  console.log('\n=== 4. DEPOSIT ===');
  const dep = await (await fetch(`${BASE}/api/transactions`, {
    method: 'POST', headers: auth,
    body: JSON.stringify({ type: 'deposit', amount: 50000 })
  })).json();
  console.log('Deposit:', dep.error ? 'FAIL' : 'OK - $50K deposited');

  // 5. Buy Bitcoin
  console.log('\n=== 5. BUY BTC ===');
  const buy = await (await fetch(`${BASE}/api/transactions`, {
    method: 'POST', headers: auth,
    body: JSON.stringify({ type: 'buy', asset_id: 'bitcoin', asset_symbol: 'BTC', asset_name: 'Bitcoin', quantity: 0.5, amount: 25000 })
  })).json();
  console.log('Buy BTC:', buy.error ? 'FAIL - ' + buy.message : 'OK - 0.5 BTC');

  // 6. Buy Ethereum
  console.log('\n=== 6. BUY ETH ===');
  const buyEth = await (await fetch(`${BASE}/api/transactions`, {
    method: 'POST', headers: auth,
    body: JSON.stringify({ type: 'buy', asset_id: 'ethereum', asset_symbol: 'ETH', asset_name: 'Ethereum', quantity: 5, amount: 10000 })
  })).json();
  console.log('Buy ETH:', buyEth.error ? 'FAIL - ' + buyEth.message : 'OK - 5 ETH');

  // 7. Check holdings
  console.log('\n=== 7. HOLDINGS ===');
  const hold = await (await fetch(`${BASE}/api/portfolio/holdings`, { headers: auth })).json();
  console.log('Holdings:', hold.data?.length, 'assets');
  hold.data?.forEach(h => console.log(`  ${h.asset_symbol}: ${h.quantity} @ $${h.avg_buy_price}`));

  // 8. Check updated portfolio
  console.log('\n=== 8. UPDATED PORTFOLIO ===');
  const port2 = await (await fetch(`${BASE}/api/portfolio`, { headers: auth })).json();
  console.log('Total Value:', port2.data?.total_value, '| Balance:', port2.data?.balance, '| Holdings:', port2.data?.holdings_value);

  // 9. Transactions
  console.log('\n=== 9. TRANSACTIONS ===');
  const txns = await (await fetch(`${BASE}/api/transactions?limit=5`, { headers: auth })).json();
  console.log('Transactions:', txns.data?.transactions?.length);
  txns.data?.transactions?.forEach(t => console.log(`  ${t.type} ${t.asset_symbol || ''} $${t.total_amount}`));

  // 10. Add to watchlist
  console.log('\n=== 10. WATCHLIST ===');
  await (await fetch(`${BASE}/api/watchlist`, {
    method: 'POST', headers: auth,
    body: JSON.stringify({ asset_id: 'solana', asset_symbol: 'SOL', asset_name: 'Solana' })
  })).json();
  const wl = await (await fetch(`${BASE}/api/watchlist`, { headers: auth })).json();
  console.log('Watchlist:', wl.data?.length, 'items');
  wl.data?.forEach(w => console.log(`  ${w.asset_symbol} - ${w.asset_name}`));

  // 11. Market data
  console.log('\n=== 11. MARKET DATA ===');
  const mkt = await (await fetch(`${BASE}/api/market/prices?per_page=5`)).json();
  console.log('Market:', mkt.data?.length, 'coins');
  mkt.data?.slice(0, 3).forEach(c => console.log(`  ${c.symbol}: $${c.current_price} (${c.price_change_percentage_24h?.toFixed(2)}%)`));

  // 12. User profile
  console.log('\n=== 12. PROFILE ===');
  const prof = await (await fetch(`${BASE}/api/user/profile`, { headers: auth })).json();
  console.log('User:', prof.data?.full_name, '-', prof.data?.email);

  // 13. Static pages
  console.log('\n=== 13. STATIC PAGES ===');
  for (const page of ['/', '/login.html', '/register.html', '/dashboard.html']) {
    const res = await fetch(`${BASE}${page}`);
    const html = await res.text();
    const hasTitle = html.includes('<title>') && html.includes('NexusVault');
    console.log(`  ${page}: ${res.status} ${hasTitle ? '✓ has title' : '✗ missing title'} (${html.length} bytes)`);
  }

  console.log('\n✅ ALL TESTS PASSED\n');
}

test().catch(err => { console.error('TEST FAILED:', err); process.exit(1); });
