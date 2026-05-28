// ═══════════════════════════════════════
// NexusVault — SSE Price Stream Service
// Broadcasts live price updates to clients
// ═══════════════════════════════════════
import { getMarketPrices, getLatestCachedPrices } from './coingecko.js';

const clients = new Set();
let streamInterval = null;
let latestPrices = null;

/**
 * Add SSE client connection
 */
export function addClient(res) {
  // Set SSE headers
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });

  // Send initial data if available
  if (latestPrices) {
    res.write(`data: ${JSON.stringify({ type: 'prices', data: latestPrices })}\n\n`);
  }

  clients.add(res);
  console.log(`SSE client connected (total: ${clients.size})`);

  // Handle disconnect
  res.on('close', () => {
    clients.delete(res);
    console.log(`SSE client disconnected (total: ${clients.size})`);
    if (clients.size === 0) stopStream();
  });

  // Start streaming if not already running
  if (!streamInterval) startStream();

  // Keep alive ping every 30s
  const keepAlive = setInterval(() => {
    if (clients.has(res)) {
      res.write(': keepalive\n\n');
    } else {
      clearInterval(keepAlive);
    }
  }, 30000);
}

/**
 * Broadcast price update to all clients
 */
function broadcast(data) {
  const message = `data: ${JSON.stringify(data)}\n\n`;
  for (const client of clients) {
    try {
      client.write(message);
    } catch {
      clients.delete(client);
    }
  }
}

/**
 * Start price polling and broadcasting
 */
function startStream() {
  if (streamInterval) return;
  console.log('Starting price stream...');

  const fetchAndBroadcast = async () => {
    try {
      const prices = await getMarketPrices(1, 50);
      if (prices) {
        // Build simplified price map for efficient client updates
        const priceMap = prices.map(coin => ({
          id: coin.id,
          symbol: coin.symbol,
          current_price: coin.current_price,
          price_change_percentage_24h: coin.price_change_percentage_24h,
          market_cap: coin.market_cap,
          total_volume: coin.total_volume
        }));

        latestPrices = priceMap;
        broadcast({ type: 'prices', data: priceMap, ts: Date.now() });
      }
    } catch (err) {
      console.error('Price stream error:', err.message);
    }
  };

  // Initial fetch
  fetchAndBroadcast();

  // Poll every 30 seconds
  streamInterval = setInterval(fetchAndBroadcast, 30000);
}

/**
 * Stop price stream
 */
function stopStream() {
  if (streamInterval) {
    clearInterval(streamInterval);
    streamInterval = null;
    console.log('Price stream stopped');
  }
}

export default { addClient };
