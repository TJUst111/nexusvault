async function test() {
  console.log('Fetching /api/market/detail/bitcoin...');
  try {
    const res = await fetch('http://localhost:3000/api/market/detail/bitcoin');
    console.log('Detail Status:', res.status);
    const json = await res.json();
    console.log('Detail Name:', json.data.name);
    console.log('Detail Price (USD):', json.data.market_data.current_price.usd);
  } catch (err) {
    console.error('Detail fetch error:', err);
  }

  console.log('\nFetching /api/market/chart/bitcoin...');
  try {
    const res = await fetch('http://localhost:3000/api/market/chart/bitcoin?days=7');
    console.log('Chart Status:', res.status);
    const json = await res.json();
    console.log('Chart Prices Length:', json.data.prices.length);
    console.log('First price point:', json.data.prices[0]);
    console.log('Last price point:', json.data.prices[json.data.prices.length - 1]);
  } catch (err) {
    console.error('Chart fetch error:', err);
  }
}
test();
