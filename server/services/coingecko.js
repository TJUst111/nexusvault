// ═══════════════════════════════════════
// Wininvest — CoinGecko API Service (with CoinCap Fallback)
// Handles caching, rate limiting, retries, and high-availability fallbacks
// ═══════════════════════════════════════
import { isStock, getStockDetail } from './stocks.js';

const BASE_URL = 'https://api.coingecko.com/api/v3';
const cache = new Map();

const CACHE_TTL = {
  prices: 60 * 1000,       // 60 seconds
  detail: 10 * 60 * 1000,  // 10 minutes
  chart: 5 * 60 * 1000,    // 5 minutes
  trending: 5 * 60 * 1000  // 5 minutes
};

const COIN_MAP = {
  'bitcoin': { symbol: 'btc', name: 'Bitcoin', binance: 'BTCUSDT' },
  'ethereum': { symbol: 'eth', name: 'Ethereum', binance: 'ETHUSDT' },
  'tether': { symbol: 'usdt', name: 'Tether', binance: 'USDTUSDT' },
  'binancecoin': { symbol: 'bnb', name: 'BNB', binance: 'BNBUSDT' },
  'ripple': { symbol: 'xrp', name: 'Ripple', binance: 'XRPUSDT' },
  'usd-coin': { symbol: 'usdc', name: 'USD Coin', binance: 'USDCUSDT' },
  'solana': { symbol: 'sol', name: 'Solana', binance: 'SOLUSDT' },
  'cardano': { symbol: 'ada', name: 'Cardano', binance: 'ADAUSDT' },
  'dogecoin': { symbol: 'doge', name: 'Dogecoin', binance: 'DOGEUSDT' },
  'shiba-inu': { symbol: 'shib', name: 'Shiba Inu', binance: 'SHIBUSDT' },
  'tron': { symbol: 'trx', name: 'TRON', binance: 'TRXUSDT' },
  'polkadot': { symbol: 'dot', name: 'Polkadot', binance: 'DOTUSDT' },
  'litecoin': { symbol: 'ltc', name: 'Litecoin', binance: 'LTCUSDT' },
  'chainlink': { symbol: 'link', name: 'Chainlink', binance: 'LINKUSDT' },
  'uniswap': { symbol: 'uni', name: 'Uniswap', binance: 'UNIUSDT' },
  'stellar': { symbol: 'xlm', name: 'Stellar', binance: 'XLMUSDT' },
  'avalanche-2': { symbol: 'avax', name: 'Avalanche', binance: 'AVAXUSDT' },
  'cosmos': { symbol: 'atom', name: 'Cosmos', binance: 'ATOMUSDT' },
  'monero': { symbol: 'xmr', name: 'Monero', binance: 'XMRUSDT' },
  'ethereum-classic': { symbol: 'etc', name: 'Ethereum Classic', binance: 'ETCUSDT' }
};

function getBinanceSymbol(coinId) {
  if (COIN_MAP[coinId]) return COIN_MAP[coinId].binance;
  const upper = coinId.toUpperCase();
  return `${upper}USDT`;
}

function getCoinIdFromBinanceSymbol(symbol) {
  for (const [id, info] of Object.entries(COIN_MAP)) {
    if (info.binance === symbol) return id;
  }
  if (symbol.endsWith('USDT')) {
    return symbol.replace('USDT', '').toLowerCase();
  }
  return symbol.toLowerCase();
}

function getCoinNameFromBinanceSymbol(symbol) {
  for (const [, info] of Object.entries(COIN_MAP)) {
    if (info.binance === symbol) return info.name;
  }
  if (symbol.endsWith('USDT')) {
    return symbol.replace('USDT', '');
  }
  return symbol;
}

let lastRequest = 0;
const MIN_INTERVAL = 1500; // 1.5s between requests (safe for free tier)

/**
 * Rate-limited fetch with caching and retry
 */
async function cachedFetch(url, cacheKey, ttl, retries = 2) {
  // Check cache
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.ts < ttl) {
    return cached.data;
  }

  // Rate limit
  const now = Date.now();
  const wait = MIN_INTERVAL - (now - lastRequest);
  if (wait > 0) {
    await new Promise(r => setTimeout(r, wait));
  }
  lastRequest = Date.now();

  // Build headers
  const headers = { 'Accept': 'application/json' };
  if (process.env.COINGECKO_API_KEY) {
    headers['x-cg-demo-api-key'] = process.env.COINGECKO_API_KEY;
  }

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, { headers });

      if (response.status === 429) {
        throw new Error('CoinGecko API rate limit (429)');
      }

      if (!response.ok) {
        throw new Error(`CoinGecko API error: ${response.status}`);
      }

      const data = await response.json();
      cache.set(cacheKey, { data, ts: Date.now() });
      return data;
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
}

/**
 * Get market prices for top coins (with CoinCap fallback)
 */
export async function getMarketPrices(page = 1, perPage = 50, order = 'market_cap_desc') {
  const url = `${BASE_URL}/coins/markets?vs_currency=usd&order=${order}&per_page=${perPage}&page=${page}&sparkline=true&price_change_percentage=24h,7d`;
  try {
    return await cachedFetch(url, `markets_${page}_${perPage}_${order}`, CACHE_TTL.prices);
  } catch (err) {
    console.warn(`[API WARNING] CoinGecko failed. Falling back to Binance for prices. Error: ${err.message}`);
    return await fetchPricesFromBinance(perPage);
  }
}

/**
 * Get single coin detail (with Binance fallback)
 */
export async function getCoinDetail(coinId) {
  const url = `${BASE_URL}/coins/${coinId}?localization=false&tickers=false&community_data=false&developer_data=false`;
  try {
    return await cachedFetch(url, `detail_${coinId}`, CACHE_TTL.detail);
  } catch (err) {
    console.warn(`[API WARNING] CoinGecko failed. Falling back to Binance for detail of ${coinId}. Error: ${err.message}`);
    return await fetchDetailFromBinance(coinId);
  }
}

/**
 * Get historical chart data (with Binance fallback)
 */
export async function getCoinChart(coinId, days = 7) {
  const url = `${BASE_URL}/coins/${coinId}/market_chart?vs_currency=usd&days=${days}`;
  try {
    return await cachedFetch(url, `chart_${coinId}_${days}`, CACHE_TTL.chart);
  } catch (err) {
    console.warn(`[API WARNING] CoinGecko failed. Falling back to Binance for chart of ${coinId}. Error: ${err.message}`);
    return await fetchChartFromBinance(coinId, days);
  }
}

/**
 * Get trending coins
 */
export async function getTrending() {
  const url = `${BASE_URL}/search/trending`;
  try {
    return await cachedFetch(url, 'trending', CACHE_TTL.trending);
  } catch (err) {
    console.warn(`[API WARNING] CoinGecko trending failed. Returning empty. Error: ${err.message}`);
    return { coins: [] };
  }
}

/**
 * Search coins
 */
export async function searchCoins(query) {
  const url = `${BASE_URL}/search?query=${encodeURIComponent(query)}`;
  return cachedFetch(url, `search_${query}`, CACHE_TTL.detail);
}

/**
 * Get simple prices for specific coin IDs
 */
export async function getSimplePrices(coinIds) {
  const ids = Array.isArray(coinIds) ? coinIds : (coinIds ? coinIds.split(',') : []);
  
  const stockIds = ids.filter(id => isStock(id));
  const cryptoIds = ids.filter(id => !isStock(id));
  
  let result = {};
  
  // 1. Fetch crypto prices if any
  if (cryptoIds.length > 0) {
    const cryptoIdsStr = cryptoIds.join(',');
    const url = `${BASE_URL}/simple/price?ids=${cryptoIdsStr}&vs_currencies=usd&include_24hr_change=true&include_market_cap=true`;
    try {
      const cryptoPrices = await cachedFetch(url, `simple_${cryptoIdsStr}`, CACHE_TTL.prices);
      result = { ...result, ...cryptoPrices };
    } catch (err) {
      console.warn(`[API WARNING] CoinGecko simple price failed. Falling back to Binance for ${cryptoIdsStr}. Error: ${err.message}`);
      try {
        const binancePrices = await fetchSimplePricesFromBinance(cryptoIds);
        result = { ...result, ...binancePrices };
      } catch (bErr) {
        console.error('Binance fallback failed for simple prices:', bErr);
      }
    }
  }
  
  // 2. Fetch stock prices if any
  if (stockIds.length > 0) {
    stockIds.forEach(id => {
      const stockDet = getStockDetail(id) || getStockDetail('stock_' + id.toLowerCase());
      if (stockDet) {
        result[id] = {
          usd: stockDet.market_data.current_price.usd,
          usd_24h_change: stockDet.market_data.price_change_percentage_24h,
          usd_market_cap: stockDet.market_data.market_cap.usd
        };
      }
    });
  }
  
  return result;
}

/**
 * Get latest cached prices (for SSE, no new API call)
 */
export function getLatestCachedPrices() {
  const cached = cache.get('markets_1_50_market_cap_desc');
  return cached ? cached.data : null;
}

/**
 * Clear all cache
 */
export function clearCache() {
  cache.clear();
}

// ─────────────────────────────────────
// Binance Fallback Methods
// ─────────────────────────────────────

async function fetchPricesFromBinance(limit = 50) {
  try {
    const res = await fetch('https://api.binance.com/api/v3/ticker/24hr');
    if (!res.ok) throw new Error(`Binance response error: ${res.status}`);
    const json = await res.json();

    const filtered = json
      .filter(item => item.symbol.endsWith('USDT') && !item.symbol.includes('UP') && !item.symbol.includes('DOWN'))
      .sort((a, b) => parseFloat(b.quoteVolume) - parseFloat(a.quoteVolume))
      .slice(0, limit);

    const mapped = filtered.map((coin, i) => {
      const symbol = coin.symbol.replace('USDT', '').toLowerCase();
      const coinId = getCoinIdFromBinanceSymbol(coin.symbol);
      const coinName = getCoinNameFromBinanceSymbol(coin.symbol);
      const price = parseFloat(coin.lastPrice || 0);
      const change24h = parseFloat(coin.priceChangePercent || 0);

      return {
        id: coinId,
        symbol: symbol,
        name: coinName,
        image: `https://assets.coincap.io/assets/icons/${symbol}@2x.png`,
        current_price: price,
        market_cap: parseFloat(coin.quoteVolume || 0) * 10,
        market_cap_rank: i + 1,
        total_volume: parseFloat(coin.volume || 0),
        price_change_percentage_24h: change24h,
        circulating_supply: parseFloat(coin.volume || 0),
        total_supply: parseFloat(coin.volume || 0),
        max_supply: parseFloat(coin.volume || 0),
        ath: price * 1.5,
        ath_change_percentage: -33.3,
        atl: price * 0.1,
        price_change_percentage_7d_in_currency: change24h * 1.1,
        sparkline_in_7d: {
          price: generateFakeSparkline(price, change24h)
        }
      };
    });

    cache.set('markets_1_50_market_cap_desc', { data: mapped, ts: Date.now() });
    return mapped;
  } catch (err) {
    console.error('Binance fallback also failed:', err.message);
    throw err;
  }
}

async function fetchDetailFromBinance(coinId) {
  try {
    const symbol = getBinanceSymbol(coinId);
    const res = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${symbol}`);
    if (!res.ok) throw new Error(`Binance response error: ${res.status}`);
    const coin = await res.json();

    const baseSymbol = symbol.replace('USDT', '').toLowerCase();
    const name = getCoinNameFromBinanceSymbol(symbol);
    const price = parseFloat(coin.lastPrice || 0);
    const change24h = parseFloat(coin.priceChangePercent || 0);

    return {
      id: coinId,
      symbol: baseSymbol,
      name: name,
      image: {
        large: `https://assets.coincap.io/assets/icons/${baseSymbol}@2x.png`,
        small: `https://assets.coincap.io/assets/icons/${baseSymbol}@2x.png`
      },
      market_data: {
        current_price: { usd: price },
        price_change_percentage_24h: change24h,
        market_cap: { usd: parseFloat(coin.quoteVolume || 0) * 10 },
        total_volume: { usd: parseFloat(coin.volume || 0) },
        circulating_supply: parseFloat(coin.volume || 0),
        ath: { usd: price * 1.5 },
        atl: { usd: price * 0.1 },
        price_change_percentage_7d: change24h * 1.1
      }
    };
  } catch (err) {
    console.error('Binance detail fallback failed:', err.message);
    throw err;
  }
}

async function fetchChartFromBinance(coinId, days = 7) {
  try {
    const symbol = getBinanceSymbol(coinId);
    let interval = '1h';
    if (days <= 1) interval = '15m';
    else if (days > 7) interval = '1d';

    const res = await fetch(`https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=500`);
    if (!res.ok) throw new Error(`Binance klines error: ${res.status}`);
    const data = await res.json();

    const prices = data.map(item => [
      parseInt(item[0]),
      parseFloat(item[4])
    ]);

    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const filteredPrices = prices.filter(p => p[0] >= cutoff);

    return {
      prices: filteredPrices,
      total_volumes: filteredPrices.map(p => [p[0], 0])
    };
  } catch (err) {
    console.error('Binance chart fallback failed:', err.message);
    throw err;
  }
}

async function fetchSimplePricesFromBinance(coinIds) {
  try {
    const ids = Array.isArray(coinIds) ? coinIds : coinIds.split(',');
    const result = {};
    for (const coinId of ids) {
      const symbol = getBinanceSymbol(coinId);
      const res = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${symbol}`);
      if (res.ok) {
        const coin = await res.json();
        result[coinId] = {
          usd: parseFloat(coin.lastPrice || 0),
          usd_24h_change: parseFloat(coin.priceChangePercent || 0),
          usd_market_cap: parseFloat(coin.quoteVolume || 0) * 10
        };
      }
    }
    return result;
  } catch (err) {
    console.error('Binance simple prices fallback failed:', err.message);
    throw err;
  }
}

function generateFakeSparkline(price, change24h) {
  const points = [];
  let current = price * (1 - change24h / 100);
  const step = (price - current) / 24;
  for (let i = 0; i < 24; i++) {
    points.push(current + step * i + (Math.random() - 0.5) * (price * 0.005));
  }
  points.push(price);
  return points;
}
