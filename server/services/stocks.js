// ═══════════════════════════════════════
// Wininvest — Stock Market API Service
// Manages mock stock data, quotes, and indices
// ═══════════════════════════════════════

// Core stock data definition
const BASE_STOCKS = {
  'stock_sune': { id: 'stock_sune', symbol: 'SUNE', name: 'SUNation Energy, Inc.', basePrice: 5.88, change24h: 420.35, open: 1.13, high: 5.95, low: 1.10, prev: 1.13 },
  'stock_inhd': { id: 'stock_inhd', symbol: 'INHD', name: 'Inno Holdings Inc.', basePrice: 39.49, change24h: 3660.95, open: 1.05, high: 40.00, low: 1.00, prev: 1.05 },
  'stock_npt':  { id: 'stock_npt',  symbol: 'NPT',  name: 'Texxon Holding Limited', basePrice: 4.95, change24h: 283.72, open: 1.29, high: 5.10, low: 1.25, prev: 1.29 },
  'stock_aapl': { id: 'stock_aapl', symbol: 'AAPL', name: 'Apple Inc.', basePrice: 182.41, change24h: 1.24, open: 180.12, high: 183.00, low: 179.88, prev: 180.18 },
  'stock_msft': { id: 'stock_msft', symbol: 'MSFT', name: 'Microsoft Corp.', basePrice: 421.90, change24h: 0.85, open: 418.50, high: 423.10, low: 417.80, prev: 418.34 },
  'stock_tsla': { id: 'stock_tsla', symbol: 'TSLA', name: 'Tesla, Inc.', basePrice: 177.46, change24h: -2.31, open: 181.50, high: 182.40, low: 175.20, prev: 181.66 },
  'stock_nvda': { id: 'stock_nvda', symbol: 'NVDA', name: 'NVIDIA Corp.', basePrice: 906.42, change24h: 3.12, open: 878.00, high: 910.00, low: 875.00, prev: 879.02 },
  'stock_amzn': { id: 'stock_amzn', symbol: 'AMZN', name: 'Amazon.com, Inc.', basePrice: 180.05, change24h: 1.47, open: 177.30, high: 180.80, low: 176.50, prev: 177.44 },
  'stock_meta': { id: 'stock_meta', symbol: 'META', name: 'Meta Platforms, Inc.', basePrice: 502.30, change24h: -0.45, open: 504.20, high: 507.00, low: 499.50, prev: 504.58 },
  'stock_googl':{ id: 'stock_googl',symbol: 'GOOGL',name: 'Alphabet Inc.', basePrice: 153.50, change24h: 0.95, open: 152.00, high: 154.20, low: 151.80, prev: 152.05 }
};

// Core stock indices definition
const BASE_INDICES = {
  'US & CANADA': [
    { id: 'sp500', symbol: 'S&P 500', name: 'S&P 500', baseValue: 5432.12, change: -3.80, changePct: -0.07, open: 5435.92, high: 5440.12, low: 5425.80, prev: 5435.92, icon: '📈' },
    { id: 'dxy', symbol: 'DXY', name: 'U.S. Dollar Currency Index', baseValue: 100.000, change: -0.071, changePct: -0.07, open: 100.145, high: 100.214, low: 99.819, prev: 100.071, icon: '💵' },
    { id: 'dow30', symbol: 'Dow 30', name: 'Dow 30', baseValue: 50929.4, change: 165.00, changePct: 0.33, open: 50764.3, high: 50984.4, low: 50629.8, prev: 50764.3, icon: '📊' }
  ],
  'EUROPE': [
    { id: 'stoxx50', symbol: 'Euro Stoxx 50', name: 'Euro Stoxx 50', baseValue: 6062.29, change: 0.22, changePct: 0.00, open: 6049.79, high: 6084.53, low: 5980.37, prev: 6062.07, icon: '🇪🇺' },
    { id: 'uk100', symbol: 'UK 100', name: 'UK 100', baseValue: 10350.9, change: 1.70, changePct: 0.02, open: 10349.1, high: 10373.9, low: 10311.6, prev: 10349.1, icon: '🇬🇧' },
    { id: 'dax', symbol: 'DAX Index', name: 'DAX Index', baseValue: 24616.22, change: -142.83, changePct: -0.58, open: 24447.32, high: 24732.60, low: 24426.61, prev: 24759.05, icon: '🇩🇪' },
    { id: 'cac40', symbol: 'CAC 40 Index', name: 'CAC 40 Index', baseValue: 8199.290, change: -18.950, changePct: -0.23, open: 8133.460, high: 8230.470, low: 8121.400, prev: 8218.240, icon: '🇫🇷' },
    { id: 'smi', symbol: 'Swiss Market Index', name: 'Swiss Market Index SMI® Price', baseValue: 13320.99, change: -67.24, changePct: -0.50, open: 13292.49, high: 13401.53, low: 13265.50, prev: 13388.23, icon: '🇨🇭' }
  ],
  'ASIA/PACIFIC': [
    { id: 'nikkei225', symbol: 'Nikkei 225', name: 'Nikkei 225', baseValue: 38765.40, change: 139.03, changePct: 0.36, open: 38625.30, high: 38850.20, low: 38580.10, prev: 38626.37, icon: '🇯🇵' },
    { id: 'hsi', symbol: 'Hang Seng', name: 'Hang Seng Index', baseValue: 18421.15, change: -150.32, changePct: -0.81, open: 18570.40, high: 18600.50, low: 18380.20, prev: 18571.47, icon: '🇭🇰' }
  ]
};

/**
 * Returns a stable but slightly fluctuating value based on timestamp
 */
function getFluctuation(base, maxPct = 0.0015) {
  // Use a pseudo-random multiplier based on time to fluctuate slightly (+/- maxPct)
  const timeSec = Math.floor(Date.now() / 3000); // changes every 3 seconds
  const wave = Math.sin(timeSec) * 0.4 + Math.cos(timeSec * 1.5) * 0.4 + Math.sin(timeSec * 0.3) * 0.2;
  const pct = wave * maxPct;
  return base * (1 + pct);
}

/**
 * Get all stocks with live-fluctuating prices
 */
export function getStocksList() {
  return Object.keys(BASE_STOCKS).map(id => {
    const stock = BASE_STOCKS[id];
    const livePrice = getFluctuation(stock.basePrice);
    const diff = livePrice - stock.basePrice;
    const extraPct = (diff / stock.basePrice) * 100;
    
    return {
      id: stock.id,
      symbol: stock.symbol,
      name: stock.name,
      image: `https://placehold.co/64x64/0D1321/00F5FF?text=${stock.symbol}`,
      current_price: livePrice,
      market_cap: livePrice * 100000000,
      total_volume: Math.floor(livePrice * 150000),
      price_change_percentage_24h: stock.change24h + extraPct,
      sparkline_in_7d: {
        price: generateStockSparkline(stock.basePrice, stock.change24h)
      }
    };
  });
}

/**
 * Get details for a single stock
 */
export function getStockDetail(stockId) {
  const stock = BASE_STOCKS[stockId];
  if (!stock) return null;

  const livePrice = getFluctuation(stock.basePrice);
  const diff = livePrice - stock.basePrice;
  const extraPct = (diff / stock.basePrice) * 100;

  return {
    id: stock.id,
    symbol: stock.symbol.toLowerCase(),
    name: stock.name,
    image: {
      large: `https://placehold.co/128x128/0D1321/00F5FF?text=${stock.symbol}`,
      small: `https://placehold.co/64x64/0D1321/00F5FF?text=${stock.symbol}`
    },
    market_data: {
      current_price: { usd: livePrice },
      price_change_percentage_24h: stock.change24h + extraPct,
      market_cap: { usd: livePrice * 100000000 },
      total_volume: { usd: Math.floor(livePrice * 150000) * 10 },
      circulating_supply: 100000000,
      ath: { usd: stock.basePrice * 1.8 },
      atl: { usd: stock.basePrice * 0.4 },
      price_change_percentage_7d: stock.change24h * 1.05
    },
    open: stock.open,
    high: Math.max(stock.high, livePrice),
    low: Math.min(stock.low, livePrice),
    prev: stock.prev
  };
}

/**
 * Get stock historical chart data
 */
export function getStockChart(stockId, days = 7) {
  const stock = BASE_STOCKS[stockId];
  if (!stock) return null;

  const livePrice = getFluctuation(stock.basePrice);
  
  // Generate historical points ending at livePrice
  const prices = [];
  const now = Date.now();
  const step = days <= 1 ? 15 * 60 * 1000 : 24 * 60 * 60 * 1000; // 15 mins or 1 day
  const numPoints = days <= 1 ? 96 : days; // 24 hours in 15m steps, or days

  let currentVal = livePrice * (1 - (stock.change24h / 100) * (days / 365));
  if (days <= 1) {
    currentVal = livePrice * (1 - stock.change24h / 100);
  }

  const priceDiffStep = (livePrice - currentVal) / numPoints;

  for (let i = 0; i < numPoints; i++) {
    const ts = now - (numPoints - i) * step;
    // Add some noise
    const noise = (Math.sin(i * 0.3) + Math.cos(i * 0.7)) * (livePrice * 0.015);
    prices.push([
      ts,
      Math.max(0.1, currentVal + priceDiffStep * i + noise)
    ]);
  }
  // Make sure the last point matches livePrice exactly
  prices.push([now, livePrice]);

  return {
    prices,
    total_volumes: prices.map(p => [p[0], Math.floor(livePrice * 10000)])
  };
}

/**
 * Get stock market indices/quotes
 */
export function getStockIndices() {
  const result = {};
  for (const cat of Object.keys(BASE_INDICES)) {
    result[cat] = BASE_INDICES[cat].map(idx => {
      const liveValue = getFluctuation(idx.baseValue, 0.0005);
      const diff = liveValue - idx.baseValue;
      const extraPct = (diff / idx.baseValue) * 100;
      
      return {
        id: idx.id,
        symbol: idx.symbol,
        name: idx.name,
        value: liveValue,
        change: idx.change + diff,
        changePct: idx.changePct + extraPct,
        open: idx.open,
        high: Math.max(idx.high, liveValue),
        low: Math.min(idx.low, liveValue),
        prev: idx.prev,
        icon: idx.icon
      };
    });
  }
  return result;
}

/**
 * Check if the asset ID is a known stock ID
 */
export function isStock(assetId) {
  if (!assetId) return false;
  return assetId.startsWith('stock_') || !!BASE_STOCKS[assetId.toLowerCase()] || !!BASE_STOCKS['stock_' + assetId.toLowerCase()];
}

/**
 * Helper to generate sparkline points
 */
function generateStockSparkline(basePrice, change24h) {
  const points = [];
  let current = basePrice * (1 - change24h / 100);
  const step = (basePrice - current) / 24;
  for (let i = 0; i < 24; i++) {
    points.push(current + step * i + (Math.sin(i * 0.8) * (basePrice * 0.01)));
  }
  points.push(basePrice);
  return points;
}
