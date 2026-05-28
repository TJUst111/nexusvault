async function test() {
  console.log('Fetching /api/market/prices from local server...');
  try {
    const res = await fetch('http://localhost:3000/api/market/prices');
    console.log('Status:', res.status);
    const json = await res.json();
    console.log('Success:', json.success);
    if (json.data) {
      console.log('Total coins returned:', json.data.length);
      console.log('First 3 coins:');
      json.data.slice(0, 3).forEach(c => {
        console.log(`- ${c.name} (${c.symbol.toUpperCase()}): $${c.current_price}`);
      });
    }
  } catch (err) {
    console.error('Fetch error:', err);
  }
}
test();
