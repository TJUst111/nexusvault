async function test() {
  console.log('Fetching CoinGecko prices...');
  try {
    const res = await fetch('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=10&page=1&sparkline=false');
    console.log('Status:', res.status);
    console.log('Headers:', [...res.headers.entries()]);
    if (res.ok) {
      const data = await res.json();
      console.log('First coin:', data[0]);
    } else {
      const text = await res.text();
      console.log('Error Body:', text);
    }
  } catch (err) {
    console.error('Fetch error:', err);
  }
}
test();
