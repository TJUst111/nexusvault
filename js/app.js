// ═══════════════════════════════════════
// NexusVault — Main Dashboard Application
// All views rendered dynamically via JS
// Connected to real Express API backend
// ═══════════════════════════════════════
(function () {
  'use strict';

  // ── Helpers ──
  const esc = (s) => { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; };
  const fmt$ = (n) => n == null ? '$0.00' : '$' + parseFloat(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtCompact = (n) => { if (n >= 1e12) return '$' + (n/1e12).toFixed(2) + 'T'; if (n >= 1e9) return '$' + (n/1e9).toFixed(2) + 'B'; if (n >= 1e6) return '$' + (n/1e6).toFixed(2) + 'M'; return fmt$(n); };
  const fmtPct = (n) => n == null ? '0.00%' : (n >= 0 ? '+' : '') + parseFloat(n).toFixed(2) + '%';
  const fmtQty = (n) => parseFloat(n) < 0.01 ? parseFloat(n).toFixed(8) : parseFloat(n).toFixed(4);
  const ago = (d) => { const s = Math.floor((Date.now() - new Date(d)) / 1000); if (s < 60) return s + 's ago'; if (s < 3600) return Math.floor(s/60) + 'm ago'; if (s < 86400) return Math.floor(s/3600) + 'h ago'; return Math.floor(s/86400) + 'd ago'; };

  let currentView = 'dashboard';
  let currentAssetId = null;
  let marketData = [];
  let sseSource = null;
  let cachedPortfolio = null;
  let cachedHoldings = [];
  let stocksInterval = null;
  let activeHeroStockId = 'stock_sune';
  let heroStockChartDays = 7;

  // ═══════════════════
  // AUTH GUARD
  // ═══════════════════
  async function checkAuth() {
    const authed = await WininvestAPI.checkAuth();
    if (!authed) {
      window.location.href = '/login.html';
      return false;
    }
    return true;
  }

  // ═══════════════════
  // INIT
  // ═══════════════════
  document.addEventListener('DOMContentLoaded', async () => {
    const authed = await checkAuth();
    if (!authed) return;

    initUI();
    initNavigation();
    initMobileMenu();
    handleHashRoute();
    connectSSE();
  });

  function initUI() {
    const user = WininvestAPI.getUser();
    if (user) {
      const initials = (user.full_name || 'U').split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
      document.getElementById('sidebar-avatar').textContent = initials;
      document.getElementById('topbar-avatar').textContent = initials;
      document.getElementById('sidebar-username').textContent = esc(user.full_name || 'User');
      document.getElementById('sidebar-email').textContent = esc(user.email || '');
      document.getElementById('topbar-username').textContent = esc(user.full_name || 'User');
    }

    document.getElementById('logout-btn').addEventListener('click', () => WininvestAPI.logout());
  }

  // ═══════════════════
  // NAVIGATION
  // ═══════════════════
  function initNavigation() {
    document.querySelectorAll('.nav-item[data-view]').forEach(item => {
      item.addEventListener('click', () => navigateTo(item.dataset.view));
    });
  }

  function navigateTo(viewId, params = {}) {
    // Hide all views
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));

    // Update nav
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    const navItem = document.querySelector(`.nav-item[data-view="${viewId}"]`);
    if (navItem) navItem.classList.add('active');

    // Manage stocks live polling interval
    if (viewId === 'stocks') {
      if (!stocksInterval) {
        stocksInterval = setInterval(updateStocksLive, 5000);
      }
    } else {
      if (stocksInterval) {
        clearInterval(stocksInterval);
        stocksInterval = null;
      }
    }

    // Show target view
    const view = document.getElementById(`${viewId}-view`);
    if (view) {
      view.classList.add('active');
      currentView = viewId;

      // Render view content
      switch (viewId) {
        case 'dashboard': renderDashboard(); break;
        case 'markets': renderMarkets(); break;
        case 'stocks': renderStocks(); break;
        case 'portfolio': renderPortfolio(); break;
        case 'deposit': renderDeposit(); break;
        case 'transactions': renderTransactions(); break;
        case 'watchlist': renderWatchlist(); break;
        case 'asset-detail': renderAssetDetail(params.coinId); break;
        case 'settings': renderSettings(); break;
      }
    }

    // Update URL hash
    if (viewId !== 'asset-detail') {
      window.location.hash = viewId;
    }

    // Close mobile sidebar
    document.getElementById('sidebar').classList.remove('open');
  }

  function handleHashRoute() {
    const hash = window.location.hash.slice(1);
    if (hash.startsWith('markets/')) {
      const coinId = hash.split('/')[1];
      navigateTo('asset-detail', { coinId });
    } else if (hash && document.getElementById(`${hash}-view`)) {
      navigateTo(hash);
    } else {
      navigateTo('dashboard');
    }
  }

  window.addEventListener('hashchange', handleHashRoute);

  // ── Mobile Menu ──
  function initMobileMenu() {
    const toggle = document.getElementById('mobile-menu-toggle');
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebar-overlay');

    if (toggle) {
      toggle.addEventListener('click', () => sidebar.classList.toggle('open'));
    }
    if (overlay) {
      overlay.addEventListener('click', () => sidebar.classList.remove('open'));
    }
  }

  // ═══════════════════
  // TOAST
  // ═══════════════════
  function showToast(msg, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = msg;
    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('removing');
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  }

  // ═══════════════════
  // SSE REAL-TIME
  // ═══════════════════
  function connectSSE() {
    if (sseSource) sseSource.close();
    sseSource = new EventSource('/api/market/stream');

    sseSource.onmessage = (event) => {
      try {
        const { type, data } = JSON.parse(event.data);
        if (type === 'prices' && data) {
          updateLivePrices(data);
        }
      } catch { /* ignore parse errors */ }
    };

    sseSource.onerror = () => {
      sseSource.close();
      setTimeout(connectSSE, 10000);
    };
  }

  function updateLivePrices(prices) {
    prices.forEach(coin => {
      // 1. Update markets table cells
      document.querySelectorAll(`.live-price[data-coin-id="${coin.id}"]`).forEach(el => {
        el.textContent = fmt$(coin.current_price);
      });
      document.querySelectorAll(`.live-change-24h[data-coin-id="${coin.id}"]`).forEach(el => {
        el.textContent = fmtPct(coin.price_change_percentage_24h);
        el.className = 'mono live-change-24h ' + (coin.price_change_percentage_24h >= 0 ? 'text-positive' : 'text-negative');
      });
      document.querySelectorAll(`.live-mcap[data-coin-id="${coin.id}"]`).forEach(el => {
        el.textContent = fmtCompact(coin.market_cap);
      });
      document.querySelectorAll(`.live-vol[data-coin-id="${coin.id}"]`).forEach(el => {
        el.textContent = fmtCompact(coin.total_volume);
      });

      // 2. Update asset detail view if active
      if (currentView === 'asset-detail' && currentAssetId === coin.id) {
        const priceEl = document.getElementById('asset-detail-price-val');
        if (priceEl) priceEl.textContent = fmt$(coin.current_price);

        const changeEl = document.getElementById('asset-detail-change-val');
        if (changeEl) {
          changeEl.textContent = fmtPct(coin.price_change_percentage_24h);
          changeEl.className = 'asset-detail-change ' + (coin.price_change_percentage_24h >= 0 ? 'text-positive' : 'text-negative');
        }

        const mcapEl = document.getElementById('asset-detail-mcap-val');
        if (mcapEl) mcapEl.textContent = fmtCompact(coin.market_cap);

        const volEl = document.getElementById('asset-detail-vol-val');
        if (volEl) volEl.textContent = fmtCompact(coin.total_volume);

        // Update trade panel calculation
        if (window.updateTradeSummary) window.updateTradeSummary();

        // 3. Update the chart in real time
        const chart = typeof WininvestCharts !== 'undefined' ? WininvestCharts.getInstance('asset-chart') : null;
        if (chart) {
          const datasets = chart.data.datasets;
          if (datasets && datasets.length > 0) {
            const now = new Date();
            const labelStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            
            const lastLabel = chart.data.labels[chart.data.labels.length - 1];
            if (lastLabel !== labelStr) {
              chart.data.labels.push(labelStr);
              datasets[0].data.push(coin.current_price);
              if (datasets[1] && coin.total_volume) {
                datasets[1].data.push(coin.total_volume);
              }

              if (chart.data.labels.length > 30) {
                chart.data.labels.shift();
                datasets[0].data.shift();
                if (datasets[1]) datasets[1].data.shift();
              }
              chart.update('none');
            } else {
              datasets[0].data[datasets[0].data.length - 1] = coin.current_price;
              if (datasets[1] && coin.total_volume) {
                datasets[1].data[datasets[1].data.length - 1] = coin.total_volume;
              }
              chart.update('none');
            }
          }
        }
      }
    });

    // 4. Recalculate portfolio totals in real time
    updateSidebarPNLRealTime(prices);
  }

  function updateSidebarPNLRealTime(prices) {
    if (!cachedPortfolio) return;

    let totalHoldingsValue = 0;
    
    cachedHoldings.forEach(h => {
      const liveCoin = prices.find(p => p.id === h.asset_id);
      if (liveCoin) {
        h.current_price = liveCoin.current_price;
        h.current_value = h.quantity * liveCoin.current_price;
        h.pnl = h.current_value - (h.quantity * h.avg_buy_price);
        h.pnl_percentage = h.avg_buy_price > 0 ? (h.pnl / (h.quantity * h.avg_buy_price)) * 100 : 0;
      }
      totalHoldingsValue += h.current_value || 0;
    });

    const cashBalance = parseFloat(cachedPortfolio.balance || 0);
    const totalValue = cashBalance + totalHoldingsValue;
    const totalDeposited = parseFloat(cachedPortfolio.total_deposited || 0);
    const totalPnL = totalValue - totalDeposited;
    const pnlPercentage = totalDeposited > 0 ? (totalPnL / totalDeposited) * 100 : 0;

    cachedPortfolio.total_value = totalValue;
    cachedPortfolio.holdings_value = totalHoldingsValue;
    cachedPortfolio.total_pnl = totalPnL;
    cachedPortfolio.pnl_percentage = pnlPercentage;

    const sidebarVal = document.getElementById('sidebar-portfolio-value');
    if (sidebarVal) sidebarVal.textContent = fmt$(totalValue);

    const sidebarChg = document.getElementById('sidebar-portfolio-change');
    if (sidebarChg) {
      sidebarChg.textContent = fmtPct(pnlPercentage);
      sidebarChg.className = 'sidebar-portfolio-change ' + (totalPnL >= 0 ? 'positive' : 'negative');
    }

    if (currentView === 'dashboard') {
      const dashTotalVal = document.getElementById('dash-total-value');
      if (dashTotalVal) dashTotalVal.textContent = fmt$(totalValue);

      const dashTotalChg = document.getElementById('dash-total-change');
      if (dashTotalChg) {
        dashTotalChg.textContent = fmtPct(pnlPercentage) + ' all time';
        dashTotalChg.className = 'stat-card-change ' + (totalPnL >= 0 ? 'positive' : 'negative');
      }

      const dashPnLVal = document.getElementById('dash-pnl-value');
      if (dashPnLVal) {
        dashPnLVal.textContent = fmt$(totalPnL);
        dashPnLVal.className = 'stat-card-value ' + (totalPnL >= 0 ? 'text-positive' : 'text-negative');
      }

      const dashPnLChg = document.getElementById('dash-pnl-change');
      if (dashPnLChg) {
        dashPnLChg.textContent = fmtPct(pnlPercentage);
        dashPnLChg.className = 'stat-card-change ' + (totalPnL >= 0 ? 'positive' : 'negative');
      }

      cachedHoldings.forEach(h => {
        document.querySelectorAll(`.live-holding-price[data-coin-id="${h.asset_id}"]`).forEach(el => {
          el.textContent = fmt$(h.current_price);
        });
        document.querySelectorAll(`.live-holding-value[data-coin-id="${h.asset_id}"]`).forEach(el => {
          el.textContent = fmt$(h.current_value);
        });
        document.querySelectorAll(`.live-holding-pnl[data-coin-id="${h.asset_id}"]`).forEach(el => {
          el.textContent = `${fmt$(h.pnl)} (${fmtPct(h.pnl_percentage)})`;
          el.className = 'mono live-holding-pnl ' + (h.pnl >= 0 ? 'text-positive' : 'text-negative');
        });
      });
    }

    if (currentView === 'portfolio') {
      const portTotalVal = document.getElementById('port-total-value');
      if (portTotalVal) portTotalVal.textContent = fmt$(totalValue);

      const portHoldingsVal = document.getElementById('port-holdings-value');
      if (portHoldingsVal) portHoldingsVal.textContent = fmt$(totalHoldingsValue);

      const portPnLVal = document.getElementById('port-pnl-value');
      if (portPnLVal) {
        portPnLVal.textContent = fmt$(totalPnL);
        portPnLVal.className = 'stat-card-value ' + (totalPnL >= 0 ? 'text-positive' : 'text-negative');
      }

      cachedHoldings.forEach(h => {
        document.querySelectorAll(`.live-holding-price[data-coin-id="${h.asset_id}"]`).forEach(el => {
          el.textContent = fmt$(h.current_price);
        });
        document.querySelectorAll(`.live-holding-value[data-coin-id="${h.asset_id}"]`).forEach(el => {
          el.textContent = fmt$(h.current_value);
        });
        document.querySelectorAll(`.live-holding-pnl[data-coin-id="${h.asset_id}"]`).forEach(el => {
          el.textContent = `${fmt$(h.pnl)} (${fmtPct(h.pnl_percentage)})`;
          el.className = 'mono live-holding-pnl ' + (h.pnl >= 0 ? 'text-positive' : 'text-negative');
        });
      });
    }
  }

  // ═══════════════════
  // DASHBOARD VIEW
  // ═══════════════════
  async function renderDashboard() {
    const view = document.getElementById('dashboard-view');

    view.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">Dashboard</h1>
        <p class="page-subtitle">Welcome back. Here's your portfolio overview.</p>
      </div>
      <div class="stat-cards" id="dash-stat-cards">
        <div class="stat-card"><div class="skeleton" style="height:80px"></div></div>
        <div class="stat-card"><div class="skeleton" style="height:80px"></div></div>
        <div class="stat-card"><div class="skeleton" style="height:80px"></div></div>
        <div class="stat-card"><div class="skeleton" style="height:80px"></div></div>
      </div>
      <div class="grid-2-1">
        <div class="chart-section">
          <div class="chart-header">
            <span class="chart-title">Portfolio Performance</span>
            <div class="time-tabs" id="dash-time-tabs">
              <button class="time-tab" data-days="1">24H</button>
              <button class="time-tab active" data-days="7">7D</button>
              <button class="time-tab" data-days="30">1M</button>
              <button class="time-tab" data-days="90">3M</button>
            </div>
          </div>
          <div class="chart-container"><canvas id="dash-portfolio-chart"></canvas></div>
        </div>
        <div>
          <div class="chart-section" style="margin-bottom:var(--space-4)">
            <div class="chart-title" style="margin-bottom:var(--space-4)">Allocation</div>
            <div style="height:200px"><canvas id="dash-allocation-chart"></canvas></div>
            <div id="dash-allocation-legend" style="margin-top:var(--space-4)"></div>
          </div>
          <div class="data-table-wrapper">
            <div class="data-table-header">
              <span class="data-table-title">Recent Transactions</span>
            </div>
            <table class="data-table"><tbody id="dash-recent-txns"></tbody></table>
          </div>
        </div>
      </div>
      <div class="data-table-wrapper">
        <div class="data-table-header">
          <span class="data-table-title">Holdings</span>
        </div>
        <table class="data-table">
          <thead><tr><th>Asset</th><th>Quantity</th><th>Avg Buy</th><th>Current Price</th><th>Value</th><th>P&L</th></tr></thead>
          <tbody id="dash-holdings-body"></tbody>
        </table>
      </div>
    `;

    // Fetch data
    try {
      const [portfolioRes, holdingsRes, txnRes] = await Promise.all([
        WininvestAPI.get('/api/portfolio'),
        WininvestAPI.get('/api/portfolio/holdings'),
        WininvestAPI.get('/api/transactions?limit=5')
      ]);

      const p = portfolioRes.data;
      const holdings = holdingsRes.data;
      const txns = txnRes.data.transactions;

      cachedPortfolio = p;
      cachedHoldings = holdings;

      // Update sidebar
      document.getElementById('sidebar-portfolio-value').textContent = fmt$(p.total_value);
      const changeEl = document.getElementById('sidebar-portfolio-change');
      changeEl.textContent = fmtPct(p.pnl_percentage);
      changeEl.className = 'sidebar-portfolio-change ' + (p.total_pnl >= 0 ? 'positive' : 'negative');

      // Stat cards
      document.getElementById('dash-stat-cards').innerHTML = `
        <div class="stat-card">
          <div class="stat-card-header">
            <span class="stat-card-label">Total Value</span>
            <div class="stat-card-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg></div>
          </div>
          <div class="stat-card-value" id="dash-total-value">${fmt$(p.total_value)}</div>
          <div class="stat-card-change ${p.total_pnl >= 0 ? 'positive' : 'negative'}" id="dash-total-change">${fmtPct(p.pnl_percentage)} all time</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-header">
            <span class="stat-card-label">Cash Balance</span>
            <div class="stat-card-icon gold"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg></div>
          </div>
          <div class="stat-card-value">${fmt$(p.balance)}</div>
          <div class="stat-card-change" style="color:var(--text-muted)">Available to trade</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-header">
            <span class="stat-card-label">Total P&L</span>
            <div class="stat-card-icon ${p.total_pnl >= 0 ? 'green' : 'red'}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="${p.total_pnl >= 0 ? '22 7 13.5 15.5 8.5 10.5 2 17' : '22 17 13.5 8.5 8.5 13.5 2 7'}"/></svg></div>
          </div>
          <div class="stat-card-value ${p.total_pnl >= 0 ? 'text-positive' : 'text-negative'}" id="dash-pnl-value">${fmt$(p.total_pnl)}</div>
          <div class="stat-card-change ${p.total_pnl >= 0 ? 'positive' : 'negative'}" id="dash-pnl-change">${fmtPct(p.pnl_percentage)}</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-header">
            <span class="stat-card-label">Assets</span>
            <div class="stat-card-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg></div>
          </div>
          <div class="stat-card-value">${p.assets_count}</div>
          <div class="stat-card-change" style="color:var(--text-muted)">Unique assets held</div>
        </div>
      `;

      // Anime.js card entrance
      if (typeof anime !== 'undefined') {
        anime({ targets: '.stat-card', translateY: [40, 0], opacity: [0, 1], delay: anime.stagger(100), duration: 600, easing: 'easeOutExpo' });
      }

      // Holdings table
      const holdingsBody = document.getElementById('dash-holdings-body');
      if (holdings.length === 0) {
        holdingsBody.innerHTML = '<tr><td colspan="6" class="empty-state"><p>No holdings yet. Deposit funds and buy your first crypto!</p><button class="btn-deposit" onclick="document.querySelector(\'[data-view=portfolio]\').click()">Make a Deposit</button></td></tr>';
      } else {
        holdingsBody.innerHTML = holdings.map(h => `
          <tr style="cursor:pointer" onclick="window.location.hash='markets/${h.asset_id}'">
            <td><div class="asset-info"><div class="asset-details"><span class="name">${esc(h.asset_name || h.asset_symbol)}</span><br><span class="symbol">${h.asset_symbol}</span></div></div></td>
            <td class="mono">${fmtQty(h.quantity)}</td>
            <td class="mono">${fmt$(h.avg_buy_price)}</td>
            <td class="mono live-holding-price" data-coin-id="${h.asset_id}">${fmt$(h.current_price)}</td>
            <td class="mono live-holding-value" data-coin-id="${h.asset_id}" data-qty="${h.quantity}">${fmt$(h.current_value)}</td>
            <td class="mono live-holding-pnl ${h.pnl >= 0 ? 'text-positive' : 'text-negative'}" data-coin-id="${h.asset_id}" data-qty="${h.quantity}" data-avg-buy="${h.avg_buy_price}">${fmt$(h.pnl)} (${fmtPct(h.pnl_percentage)})</td>
          </tr>
        `).join('');

        // Allocation chart
        if (typeof WininvestCharts !== 'undefined') {
          WininvestCharts.createAllocationChart('dash-allocation-chart', {
            labels: holdings.map(h => h.asset_symbol),
            values: holdings.map(h => h.current_value || 0)
          });
        }
      }

      // Recent transactions
      const txnBody = document.getElementById('dash-recent-txns');
      if (txns.length === 0) {
        txnBody.innerHTML = '<tr><td colspan="4" style="text-align:center;padding:var(--space-6);color:var(--text-muted)">No transactions yet</td></tr>';
      } else {
        txnBody.innerHTML = txns.map(t => `
          <tr>
            <td><span class="badge badge-${t.type}">${t.type}</span></td>
            <td class="mono">${t.asset_symbol ? esc(t.asset_symbol) : '—'}</td>
            <td class="mono">${fmt$(t.total_amount)}</td>
            <td style="color:var(--text-muted)">${ago(t.created_at)}</td>
          </tr>
        `).join('');
      }

      // Render portfolio chart!
      renderPortfolioChart(7);

      // Time tab switching for dashboard portfolio chart
      document.querySelectorAll('#dash-time-tabs .time-tab').forEach(tab => {
        tab.addEventListener('click', async () => {
          document.querySelectorAll('#dash-time-tabs .time-tab').forEach(t => t.classList.remove('active'));
          tab.classList.add('active');
          const days = parseInt(tab.dataset.days);
          renderPortfolioChart(days);
        });
      });
    } catch (err) {
      showToast('Failed to load dashboard data', 'error');
      console.error(err);
    }
  }

  async function renderPortfolioChart(days = 7) {
    const canvasId = 'dash-portfolio-chart';
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    try {
      const holdings = cachedHoldings || [];
      const balance = cachedPortfolio ? parseFloat(cachedPortfolio.balance || 0) : 0;

      if (holdings.length === 0) {
        // Flat line for cash balance
        const now = Date.now();
        const labels = [];
        const values = [];
        for (let i = days - 1; i >= 0; i--) {
          const d = new Date(now - i * 24 * 60 * 60 * 1000);
          labels.push(d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
          values.push(balance);
        }
        if (typeof WininvestCharts !== 'undefined') {
          WininvestCharts.createPortfolioChart(canvasId, { labels, values });
        }
        return;
      }

      // Fetch charts for all assets in parallel
      const chartPromises = holdings.map(h => 
        WininvestAPI.get(`/api/market/chart/${h.asset_id}?days=${days}`)
          .then(res => ({ asset_id: h.asset_id, quantity: parseFloat(h.quantity), prices: res.data.prices }))
          .catch(() => ({ asset_id: h.asset_id, quantity: parseFloat(h.quantity), prices: [] }))
      );

      const charts = await Promise.all(chartPromises);

      // Find the chart with the maximum number of price points to use as base labels
      const validCharts = charts.filter(c => c.prices && c.prices.length > 0);
      if (validCharts.length === 0) {
        const now = Date.now();
        const labels = [];
        const values = [];
        const currentHoldingsValue = holdings.reduce((sum, h) => sum + (parseFloat(h.current_value) || 0), 0);
        for (let i = days - 1; i >= 0; i--) {
          const d = new Date(now - i * 24 * 60 * 60 * 1000);
          labels.push(d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
          values.push(balance + currentHoldingsValue);
        }
        if (typeof WininvestCharts !== 'undefined') {
          WininvestCharts.createPortfolioChart(canvasId, { labels, values });
        }
        return;
      }

      // Align time points and calculate total portfolio value at each point
      // We can use the longest chart as the time base
      const baseChart = validCharts.reduce((longest, current) => current.prices.length > longest.prices.length ? current : longest, validCharts[0]);
      
      const values = baseChart.prices.map((point, idx) => {
        const timestamp = point[0];
        let totalVal = balance; // Start with cash balance

        validCharts.forEach(c => {
          let closestPrice = 0;
          if (c.prices.length === baseChart.prices.length) {
            closestPrice = c.prices[idx][1];
          } else {
            // Find closest by timestamp
            let minDiff = Infinity;
            c.prices.forEach(p => {
              const diff = Math.abs(p[0] - timestamp);
              if (diff < minDiff) {
                minDiff = diff;
                closestPrice = p[1];
              }
            });
          }
          totalVal += closestPrice * c.quantity;
        });

        return totalVal;
      });

      const labels = baseChart.prices.map(point => {
        const d = new Date(point[0]);
        if (days <= 1) {
          return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      });

      if (typeof WininvestCharts !== 'undefined') {
        WininvestCharts.createPortfolioChart(canvasId, { labels, values });
      }
    } catch (err) {
      console.error('Failed to render portfolio chart:', err);
    }
  }

  // ═══════════════════
  // MARKETS VIEW
  // ═══════════════════
  let marketsPage = 1;

  async function renderMarkets() {
    const view = document.getElementById('markets-view');

    view.innerHTML = `
      <div class="page-header"><h1 class="page-title">Markets</h1><p class="page-subtitle">Live cryptocurrency prices and data</p></div>
      <div class="filters-bar">
        <div class="topbar-search" style="width:280px">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="position:absolute;left:12px;top:50%;transform:translateY(-50%);width:16px;height:16px;color:var(--text-muted)"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          <input type="text" placeholder="Search assets..." id="markets-search" style="width:100%;padding:var(--space-2) var(--space-4) var(--space-2) 38px;background:var(--bg-input);border:1px solid var(--border);border-radius:var(--radius-md);font-size:var(--text-sm);color:var(--text-primary)">
        </div>
      </div>
      <div class="data-table-wrapper">
        <table class="data-table">
          <thead><tr><th>#</th><th>Asset</th><th>Price</th><th>24h %</th><th>7d %</th><th>Market Cap</th><th>Volume</th><th>7d Chart</th><th style="text-align:center">Action</th></tr></thead>
          <tbody id="markets-tbody"><tr><td colspan="9" style="text-align:center;padding:var(--space-8)"><div class="skeleton" style="height:20px;width:200px;margin:0 auto"></div></td></tr></tbody>
        </table>
        <div class="pagination" id="markets-pagination"></div>
      </div>
    `;

    await fetchMarketPage(marketsPage);

    // Search
    const search = document.getElementById('markets-search');
    let debounce;
    search.addEventListener('input', () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        const q = search.value.toLowerCase().trim();
        const filtered = q ? marketData.filter(c => c.name.toLowerCase().includes(q) || c.symbol.toLowerCase().includes(q)) : marketData;
        renderMarketRows(filtered);
      }, 200);
    });
  }

  async function fetchMarketPage(page) {
    try {
      let data;
      try {
        const res = await WininvestAPI.get(`/api/market/prices?page=${page}&per_page=25`);
        data = res.data;
      } catch {
        const res = await fetch(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=25&page=${page}&sparkline=true&price_change_percentage=7d`);
        data = await res.json();
      }
      marketData = data;
      renderMarketRows(data);
      renderMarketsPagination(page);
    } catch {
      document.getElementById('markets-tbody').innerHTML = '<tr><td colspan="9" style="text-align:center;padding:var(--space-8);color:var(--red)">Failed to load market data</td></tr>';
    }
  }

  function renderMarketRows(data) {
    const tbody = document.getElementById('markets-tbody');
    if (!data || data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:var(--space-8);color:var(--text-muted)">No results found</td></tr>';
      return;
    }
    tbody.innerHTML = data.map((coin, i) => {
      const c24 = coin.price_change_percentage_24h;
      const c7d = coin.price_change_percentage_7d_in_currency;
      const sparkId = `mkt-spark-${coin.id}`;
      return `
        <tr style="cursor:pointer" onclick="window.location.hash='markets/${coin.id}'">
          <td style="color:var(--text-muted)">${(marketsPage - 1) * 25 + i + 1}</td>
          <td><div class="asset-info"><img class="asset-icon" src="${coin.image}" alt="${coin.symbol}"><div class="asset-details"><span class="name">${esc(coin.name)}</span><span class="symbol">${coin.symbol.toUpperCase()}</span></div></div></td>
          <td class="mono live-price" data-coin-id="${coin.id}">${fmt$(coin.current_price)}</td>
          <td class="mono live-change-24h ${c24 >= 0 ? 'text-positive' : 'text-negative'}" data-coin-id="${coin.id}">${fmtPct(c24)}</td>
          <td class="mono live-change-7d ${c7d >= 0 ? 'text-positive' : 'text-negative'}" data-coin-id="${coin.id}">${fmtPct(c7d)}</td>
          <td class="mono live-mcap" data-coin-id="${coin.id}">${fmtCompact(coin.market_cap)}</td>
          <td class="mono live-vol" data-coin-id="${coin.id}">${fmtCompact(coin.total_volume)}</td>
          <td style="width:80px;height:32px"><div style="position:relative; width:80px; height:32px;"><canvas id="${sparkId}"></canvas></div></td>
          <td style="text-align:center"><button class="btn-trade" onclick="event.stopPropagation(); window.location.hash='markets/${coin.id}'">Trade</button></td>
        </tr>
      `;
    }).join('');

    if (typeof WininvestCharts !== 'undefined') {
      requestAnimationFrame(() => {
        data.forEach(coin => {
          if (coin.sparkline_in_7d?.price) {
            WininvestCharts.createSparkline(`mkt-spark-${coin.id}`, coin.sparkline_in_7d.price, (coin.price_change_percentage_7d_in_currency || 0) >= 0);
          }
        });
      });
    }
  }

  function renderMarketsPagination(current) {
    const container = document.getElementById('markets-pagination');
    let html = '';
    for (let p = 1; p <= 5; p++) {
      html += `<button class="${p === current ? 'active' : ''}" data-page="${p}">${p}</button>`;
    }
    container.innerHTML = html;
    container.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => { marketsPage = parseInt(btn.dataset.page); fetchMarketPage(marketsPage); });
    });
  }

  // ═══════════════════
  // STOCKS VIEW
  // ═══════════════════
  async function renderStocks() {
    const view = document.getElementById('stocks-view');

    view.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">Stocks</h1>
        <p class="page-subtitle">Interactive stock trading and market indices</p>
      </div>

      <div class="grid-2-1" style="margin-bottom:var(--space-6)">
        <div class="chart-section">
          <div class="chart-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:var(--space-2)">
            <div style="display:flex; align-items:center; gap:var(--space-3)">
              <div id="hero-stock-icon" class="coin-icon-circle" style="background:var(--cyan); width:40px; height:40px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-family:var(--font-heading); font-weight:800; color:var(--bg-primary); font-size:var(--text-md)">SUNE</div>
              <div>
                <span class="chart-title" id="hero-stock-name">SUNation Energy, Inc.</span>
                <div style="display:flex; align-items:center; gap:var(--space-2); margin-top:2px">
                  <span class="mono" id="hero-stock-price" style="font-size:var(--text-lg); font-weight:700; color:var(--text-primary)">$0.00</span>
                  <span class="mono" id="hero-stock-change" style="font-size:var(--text-sm); font-weight:600">+0.00%</span>
                </div>
              </div>
            </div>
            <div class="time-tabs" id="hero-stock-time-tabs">
              <button class="time-tab" data-days="1">24H</button>
              <button class="time-tab active" data-days="7">7D</button>
              <button class="time-tab" data-days="30">1M</button>
              <button class="time-tab" data-days="90">3M</button>
              <button class="time-tab" data-days="365">1Y</button>
            </div>
          </div>
          <div class="chart-container" style="height:300px; position:relative"><canvas id="hero-stock-chart"></canvas></div>
        </div>

        <div class="trade-panel" id="hero-trade-panel" style="display:flex; flex-direction:column; justify-content:space-between">
          <div>
            <h3 style="font-family:var(--font-heading); font-size:var(--text-base); color:var(--cyan); margin-bottom:var(--space-3)">Quick Trade</h3>
            <div class="trade-tabs" style="margin-bottom:var(--space-4)">
              <button class="trade-tab active-buy" id="hero-tab-buy" onclick="switchHeroTradeTab('buy')">Buy</button>
              <button class="trade-tab" id="hero-tab-sell" onclick="switchHeroTradeTab('sell')">Sell</button>
            </div>
            <div class="trade-input-group">
              <label>Amount (USD)</label>
              <input type="number" class="trade-input" id="hero-trade-amount" placeholder="0.00" min="0" step="0.01" oninput="updateHeroTradeSummary()">
            </div>
            <div class="trade-summary" style="margin-top:var(--space-4)">
              <div class="trade-summary-row"><span>Qty to Trade</span><span class="mono" id="hero-trade-qty">0</span></div>
              <div class="trade-summary-row"><span>Total Cost</span><span class="mono" id="hero-trade-total">$0.00</span></div>
            </div>
          </div>
          <button class="btn-buy" id="hero-trade-execute-btn" onclick="executeHeroTrade()" style="width:100%; margin-top:var(--space-4)">Buy SUNE</button>
        </div>
      </div>

      <div class="data-table-wrapper" style="margin-bottom:var(--space-6)">
        <div class="data-table-header"><span class="data-table-title">Available Stocks</span></div>
        <table class="data-table">
          <thead>
            <tr>
              <th>Symbol</th>
              <th>Company</th>
              <th>Price</th>
              <th>24h Change</th>
              <th>Market Cap</th>
              <th>Volume</th>
              <th style="text-align:center">Action</th>
            </tr>
          </thead>
          <tbody id="stocks-tbody">
            <tr><td colspan="7" style="text-align:center;padding:var(--space-8)"><div class="skeleton" style="height:20px;width:200px;margin:0 auto"></div></td></tr>
          </tbody>
        </table>
      </div>

      <div class="data-table-wrapper">
        <div class="data-table-header">
          <span class="data-table-title">Stock Market Quotes</span>
        </div>
        <div class="indices-grid" style="display:flex; flex-direction:column; gap:var(--space-6); padding:var(--space-4)" id="indices-container">
          <div style="text-align:center;padding:var(--space-8)"><div class="skeleton" style="height:20px;width:200px;margin:0 auto"></div></div>
        </div>
      </div>
    `;

    // Load initial data and render chart
    await updateStocksLive(true);
    await renderHeroStockChart();

    // Setup time tab listeners
    document.querySelectorAll('#hero-stock-time-tabs .time-tab').forEach(tab => {
      tab.addEventListener('click', async () => {
        document.querySelectorAll('#hero-stock-time-tabs .time-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        heroStockChartDays = parseInt(tab.dataset.days);
        await renderHeroStockChart();
      });
    });
  }

  async function renderHeroStockChart() {
    const canvas = document.getElementById('hero-stock-chart');
    if (!canvas) return;

    try {
      const res = await WininvestAPI.get(`/api/market/chart/${activeHeroStockId}?days=${heroStockChartDays}`);
      const chartData = res.data;
      if (chartData.prices && typeof WininvestCharts !== 'undefined') {
        const prices = chartData.prices.map(p => p[1]);
        const labels = chartData.prices.map(p => {
          const d = new Date(p[0]);
          if (heroStockChartDays <= 1) {
            return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          }
          return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        });
        const volumes = chartData.total_volumes ? chartData.total_volumes.map(v => v[1]) : [];
        WininvestCharts.createAssetChart('hero-stock-chart', { prices, labels, volumes });
      }
    } catch (err) {
      console.error('Failed to render hero stock chart:', err);
    }
  }

  async function updateStocksLive(forceChartRefresh = false) {
    if (currentView !== 'stocks') return;

    try {
      const [stocksRes, quotesRes] = await Promise.all([
        WininvestAPI.get('/api/market/stocks'),
        WininvestAPI.get('/api/market/stock-quotes')
      ]);

      const stocks = stocksRes.data || [];
      const quotes = quotesRes.data || {};

      // Find hero stock
      const hero = stocks.find(s => s.id === activeHeroStockId);
      if (hero) {
        const heroName = document.getElementById('hero-stock-name');
        const heroPrice = document.getElementById('hero-stock-price');
        const heroChange = document.getElementById('hero-stock-change');
        const heroIcon = document.getElementById('hero-stock-icon');
        const heroExecuteBtn = document.getElementById('hero-trade-execute-btn');

        if (heroName) heroName.textContent = esc(hero.name);
        if (heroPrice) heroPrice.textContent = fmt$(hero.current_price);
        if (heroChange) {
          heroChange.textContent = fmtPct(hero.price_change_percentage_24h);
          heroChange.className = 'mono ' + (hero.price_change_percentage_24h >= 0 ? 'text-positive' : 'text-negative');
        }
        if (heroIcon) {
          heroIcon.textContent = hero.symbol;
          heroIcon.style.background = hero.price_change_percentage_24h >= 0 ? 'var(--cyan)' : 'var(--red)';
        }
        if (heroExecuteBtn) {
          heroExecuteBtn.textContent = `${heroTradeMode === 'buy' ? 'Buy' : 'Sell'} ${hero.symbol}`;
        }

        // Save active price for trade panels
        const view = document.getElementById('stocks-view');
        if (view) {
          view._heroPrice = hero.current_price;
          view._heroSymbol = hero.symbol;
          view._heroName = hero.name;
        }
      }

      // Render available stocks table
      const tbody = document.getElementById('stocks-tbody');
      if (tbody) {
        tbody.innerHTML = stocks.map(stock => {
          return `
            <tr style="cursor:pointer" onclick="window.location.hash='markets/${stock.id}'">
              <td><span class="badge badge-buy" style="font-family:var(--font-mono)">${stock.symbol}</span></td>
              <td><span style="font-weight:600">${esc(stock.name)}</span></td>
              <td class="mono live-stock-price" data-stock-id="${stock.id}">${fmt$(stock.current_price)}</td>
              <td class="mono live-stock-change ${stock.price_change_percentage_24h >= 0 ? 'text-positive' : 'text-negative'}" data-stock-id="${stock.id}">${fmtPct(stock.price_change_percentage_24h)}</td>
              <td class="mono live-stock-mcap" data-stock-id="${stock.id}">${fmtCompact(stock.market_cap)}</td>
              <td class="mono live-stock-vol" data-stock-id="${stock.id}">${fmtCompact(stock.total_volume)}</td>
              <td style="text-align:center">
                <button class="btn-trade" onclick="event.stopPropagation(); selectHeroStock('${stock.id}')" style="margin-right:var(--space-2)">View</button>
                <button class="btn-buy" onclick="event.stopPropagation(); window.location.hash='markets/${stock.id}'">Trade</button>
              </td>
            </tr>
          `;
        }).join('');
      }

      // Render indices grouped tables
      const indicesContainer = document.getElementById('indices-container');
      if (indicesContainer) {
        let indicesHTML = '';
        const fmtVal = (val, dec = 2) => val.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
        const fmtChg = (val, dec = 2) => (val >= 0 ? '+' : '') + fmtVal(val, dec);

        for (const category of Object.keys(quotes)) {
          const categoryList = quotes[category] || [];
          indicesHTML += `
            <div class="index-category" style="margin-bottom:var(--space-4)">
              <h4 style="font-family:var(--font-heading); color:var(--cyan); text-transform:uppercase; font-size:var(--text-xs); margin-bottom:var(--space-3); display:flex; align-items:center; gap:var(--space-2)">
                <span>${category}</span>
              </h4>
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Index</th>
                    <th>Value</th>
                    <th>Change</th>
                    <th>Change %</th>
                    <th>Open</th>
                    <th>High</th>
                    <th>Low</th>
                    <th>Prev</th>
                  </tr>
                </thead>
                <tbody>
                  ${categoryList.map(idx => {
                    const dec = idx.id === 'dxy' ? 3 : 2;
                    return `
                      <tr>
                        <td>
                          <span style="font-size:var(--text-sm); font-weight:600; display:flex; align-items:center; gap:var(--space-2)">
                            <span>${idx.icon}</span>
                            <span>${esc(idx.symbol)}</span>
                          </span>
                        </td>
                        <td class="mono" style="font-weight:600">${fmtVal(idx.value, dec)}</td>
                        <td class="mono ${idx.change >= 0 ? 'text-positive' : 'text-negative'}">${fmtChg(idx.change, dec)}</td>
                        <td class="mono ${idx.changePct >= 0 ? 'text-positive' : 'text-negative'}">${fmtPct(idx.changePct)}</td>
                        <td class="mono" style="color:var(--text-muted)">${fmtVal(idx.open, dec)}</td>
                        <td class="mono" style="color:var(--text-muted)">${fmtVal(idx.high, dec)}</td>
                        <td class="mono" style="color:var(--text-muted)">${fmtVal(idx.low, dec)}</td>
                        <td class="mono" style="color:var(--text-muted)">${fmtVal(idx.prev, dec)}</td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          `;
        }
        indicesContainer.innerHTML = indicesHTML;
      }
    } catch (err) {
      console.error('Failed to update stocks live data:', err);
    }
  }

  // ── Hero Trade Functions (global) ──
  let heroTradeMode = 'buy';
  window.switchHeroTradeTab = (mode) => {
    heroTradeMode = mode;
    document.getElementById('hero-tab-buy').className = 'trade-tab' + (mode === 'buy' ? ' active-buy' : '');
    document.getElementById('hero-tab-sell').className = 'trade-tab' + (mode === 'sell' ? ' active-sell' : '');
    const btn = document.getElementById('hero-trade-execute-btn');
    const view = document.getElementById('stocks-view');
    btn.className = mode === 'buy' ? 'btn-buy' : 'btn-sell';
    btn.textContent = `${mode === 'buy' ? 'Buy' : 'Sell'} ${view._heroSymbol || ''}`;
  };

  window.updateHeroTradeSummary = () => {
    const view = document.getElementById('stocks-view');
    const amount = parseFloat(document.getElementById('hero-trade-amount').value) || 0;
    const price = view._heroPrice || 0;
    const qty = price > 0 ? amount / price : 0;
    document.getElementById('hero-trade-qty').textContent = fmtQty(qty);
    document.getElementById('hero-trade-total').textContent = fmt$(amount);
  };

  window.executeHeroTrade = async () => {
    const view = document.getElementById('stocks-view');
    const amount = parseFloat(document.getElementById('hero-trade-amount').value);
    if (!amount || amount <= 0) return showToast('Enter a valid amount', 'error');

    const price = view._heroPrice || 0;
    const quantity = price > 0 ? amount / price : 0;

    try {
      await WininvestAPI.post('/api/transactions', {
        type: heroTradeMode,
        asset_symbol: view._heroSymbol,
        asset_id: activeHeroStockId,
        asset_name: view._heroName,
        quantity: quantity,
        amount: amount
      });
      showToast(`${heroTradeMode === 'buy' ? 'Bought' : 'Sold'} ${fmtQty(quantity)} ${view._heroSymbol} for ${fmt$(amount)}`, 'success');
      document.getElementById('hero-trade-amount').value = '';
      window.updateHeroTradeSummary();

      // Refresh portfolio caches immediately
      try {
        const [portfolioRes, holdingsRes] = await Promise.all([
          WininvestAPI.get('/api/portfolio'),
          WininvestAPI.get('/api/portfolio/holdings')
        ]);
        cachedPortfolio = portfolioRes.data;
        cachedHoldings = holdingsRes.data;

        // Update sidebar portfolio values
        const sidebarVal = document.getElementById('sidebar-portfolio-value');
        if (sidebarVal) sidebarVal.textContent = fmt$(cachedPortfolio.total_value);
        const changeEl = document.getElementById('sidebar-portfolio-change');
        if (changeEl) {
          changeEl.textContent = fmtPct(cachedPortfolio.pnl_percentage);
          changeEl.className = 'sidebar-portfolio-change ' + (cachedPortfolio.total_pnl >= 0 ? 'positive' : 'negative');
        }
      } catch (cacheErr) {
        console.error('Failed to update cached portfolio:', cacheErr);
      }
    } catch (err) {
      showToast(err.message || 'Trade failed', 'error');
    }
  };

  window.selectHeroStock = async (stockId) => {
    activeHeroStockId = stockId;
    // Reset quick trade input
    const amountInput = document.getElementById('hero-trade-amount');
    if (amountInput) amountInput.value = '';
    window.updateHeroTradeSummary();

    // Trigger update and re-render chart
    await updateStocksLive(true);
    await renderHeroStockChart();
  };

  // ═══════════════════
  // ASSET DETAIL VIEW
  // ═══════════════════
  async function renderAssetDetail(coinId) {
    if (!coinId) return navigateTo('markets');
    currentAssetId = coinId;

    const view = document.getElementById('asset-detail-view');
    view.innerHTML = '<div style="text-align:center;padding:var(--space-12)"><div class="skeleton" style="height:200px"></div></div>';

    try {
      let detail, chartData;
      try {
        const [dRes, cRes] = await Promise.all([
          WininvestAPI.get(`/api/market/detail/${coinId}`),
          WininvestAPI.get(`/api/market/chart/${coinId}?days=7`)
        ]);
        detail = dRes.data;
        chartData = cRes.data;
      } catch {
        const [dRes, cRes] = await Promise.all([
          fetch(`https://api.coingecko.com/api/v3/coins/${coinId}?localization=false&tickers=false&community_data=false&developer_data=false`),
          fetch(`https://api.coingecko.com/api/v3/coins/${coinId}/market_chart?vs_currency=usd&days=7`)
        ]);
        detail = await dRes.json();
        chartData = await cRes.json();
      }

      const md = detail.market_data || detail;
      const price = md.current_price?.usd || md.current_price || 0;
      const change24h = md.price_change_percentage_24h || 0;
      const image = detail.image?.large || detail.image?.small || '';

      view.innerHTML = `
        <button class="btn-back" onclick="navigateTo('${coinId.startsWith('stock_') ? 'stocks' : 'markets'}')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
          Back to ${coinId.startsWith('stock_') ? 'Stocks' : 'Markets'}
        </button>
        <div class="asset-detail-header">
          <img src="${image}" alt="${esc(detail.name)}" style="width:48px;height:48px;border-radius:50%">
          <div>
            <div class="asset-detail-name">${esc(detail.name)}</div>
            <div class="asset-detail-symbol">${(detail.symbol || '').toUpperCase()}</div>
          </div>
          <div style="margin-left:auto;text-align:right">
            <div class="asset-detail-price" id="asset-detail-price-val">${fmt$(price)}</div>
            <div class="asset-detail-change ${change24h >= 0 ? 'text-positive' : 'text-negative'}" id="asset-detail-change-val">${fmtPct(change24h)}</div>
          </div>
        </div>
        <div class="grid-2-1">
          <div>
            <div class="chart-section">
              <div class="chart-header">
                <span class="chart-title">Price Chart</span>
                <div class="time-tabs" id="asset-time-tabs">
                  <button class="time-tab" data-days="1">24H</button>
                  <button class="time-tab active" data-days="7">7D</button>
                  <button class="time-tab" data-days="30">1M</button>
                  <button class="time-tab" data-days="90">3M</button>
                  <button class="time-tab" data-days="365">1Y</button>
                </div>
              </div>
              <div class="chart-container"><canvas id="asset-chart"></canvas></div>
            </div>
            <div class="asset-stats-grid">
              <div class="asset-stat"><div class="asset-stat-label">Market Cap</div><div class="asset-stat-value" id="asset-detail-mcap-val">${fmtCompact(md.market_cap?.usd || md.market_cap || 0)}</div></div>
              <div class="asset-stat"><div class="asset-stat-label">24h Volume</div><div class="asset-stat-value" id="asset-detail-vol-val">${fmtCompact(md.total_volume?.usd || md.total_volume || 0)}</div></div>
              <div class="asset-stat"><div class="asset-stat-label">Circulating Supply</div><div class="asset-stat-value">${(md.circulating_supply || 0).toLocaleString()}</div></div>
              <div class="asset-stat"><div class="asset-stat-label">All-Time High</div><div class="asset-stat-value">${fmt$(md.ath?.usd || md.ath || 0)}</div></div>
              <div class="asset-stat"><div class="asset-stat-label">All-Time Low</div><div class="asset-stat-value">${fmt$(md.atl?.usd || md.atl || 0)}</div></div>
              <div class="asset-stat"><div class="asset-stat-label">7d Change</div><div class="asset-stat-value ${(md.price_change_percentage_7d || 0) >= 0 ? 'text-positive' : 'text-negative'}">${fmtPct(md.price_change_percentage_7d)}</div></div>
            </div>
          </div>
          <div>
            <div class="trade-panel" id="trade-panel">
              <div class="trade-tabs">
                <button class="trade-tab active-buy" id="tab-buy" onclick="switchTradeTab('buy')">Buy</button>
                <button class="trade-tab" id="tab-sell" onclick="switchTradeTab('sell')">Sell</button>
              </div>
              <div id="trade-form">
                <div class="trade-input-group">
                  <label>Amount (USD)</label>
                  <input type="number" class="trade-input" id="trade-amount" placeholder="0.00" min="0" step="0.01" oninput="updateTradeSummary()">
                </div>
                <div class="trade-summary">
                  <div class="trade-summary-row"><span>Price</span><span class="mono" id="trade-price">${fmt$(price)}</span></div>
                  <div class="trade-summary-row"><span>Quantity</span><span class="mono" id="trade-qty">0</span></div>
                  <div class="trade-summary-row"><span>Total</span><span class="mono" id="trade-total">$0.00</span></div>
                </div>
                <button class="btn-buy" id="trade-execute-btn" onclick="executeTrade()">Buy ${(detail.symbol || '').toUpperCase()}</button>
              </div>
              <div style="margin-top:var(--space-5);padding-top:var(--space-4);border-top:1px solid var(--border)">
                <div class="trade-input-group">
                  <label>Quick Deposit (USD)</label>
                  <input type="number" class="trade-input" id="deposit-amount" placeholder="1000.00" min="0">
                </div>
                <button class="btn-deposit" style="width:100%" onclick="executeDeposit()">Deposit Funds</button>
              </div>
            </div>
          </div>
        </div>
      `;

      // Render chart
      if (chartData.prices && typeof WininvestCharts !== 'undefined') {
        const prices = chartData.prices.map(p => p[1]);
        const labels = chartData.prices.map(p => {
          const d = new Date(p[0]);
          return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        });
        const volumes = chartData.total_volumes ? chartData.total_volumes.map(v => v[1]) : [];

        WininvestCharts.createAssetChart('asset-chart', { prices, labels, volumes });
      }

      // Time tab switching
      document.querySelectorAll('#asset-time-tabs .time-tab').forEach(tab => {
        tab.addEventListener('click', async () => {
          document.querySelectorAll('#asset-time-tabs .time-tab').forEach(t => t.classList.remove('active'));
          tab.classList.add('active');
          const days = tab.dataset.days;
          try {
            let cd;
            try {
              const r = await WininvestAPI.get(`/api/market/chart/${coinId}?days=${days}`);
              cd = r.data;
            } catch {
              const r = await fetch(`https://api.coingecko.com/api/v3/coins/${coinId}/market_chart?vs_currency=usd&days=${days}`);
              cd = await r.json();
            }
            if (cd.prices && typeof WininvestCharts !== 'undefined') {
              WininvestCharts.createAssetChart('asset-chart', {
                prices: cd.prices.map(p => p[1]),
                labels: cd.prices.map(p => new Date(p[0]).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })),
                volumes: cd.total_volumes ? cd.total_volumes.map(v => v[1]) : []
              });
            }
          } catch { showToast('Failed to load chart data', 'error'); }
        });
      });

      // Store price for trade calculations
      view._assetPrice = price;
      view._assetSymbol = (detail.symbol || '').toUpperCase();
      view._assetId = coinId;
      view._assetName = detail.name;

    } catch (err) {
      view.innerHTML = '<div class="empty-state"><h3>Failed to load asset</h3><p>Please try again later</p><button class="btn-back" onclick="navigateTo(\'markets\')">Back to Markets</button></div>';
      console.error(err);
    }
  }

  // ── Trade Functions (global) ──
  window.navigateTo = navigateTo;

  let tradeMode = 'buy';
  window.switchTradeTab = (mode) => {
    tradeMode = mode;
    document.getElementById('tab-buy').className = 'trade-tab' + (mode === 'buy' ? ' active-buy' : '');
    document.getElementById('tab-sell').className = 'trade-tab' + (mode === 'sell' ? ' active-sell' : '');
    const btn = document.getElementById('trade-execute-btn');
    const view = document.getElementById('asset-detail-view');
    btn.className = mode === 'buy' ? 'btn-buy' : 'btn-sell';
    btn.textContent = `${mode === 'buy' ? 'Buy' : 'Sell'} ${view._assetSymbol || ''}`;
  };

  window.updateTradeSummary = () => {
    const view = document.getElementById('asset-detail-view');
    const amount = parseFloat(document.getElementById('trade-amount').value) || 0;
    const price = view._assetPrice || 0;
    const qty = price > 0 ? amount / price : 0;
    document.getElementById('trade-qty').textContent = fmtQty(qty);
    document.getElementById('trade-total').textContent = fmt$(amount);
  };

  window.executeTrade = async () => {
    const view = document.getElementById('asset-detail-view');
    const amount = parseFloat(document.getElementById('trade-amount').value);
    if (!amount || amount <= 0) return showToast('Enter a valid amount', 'error');

    const price = view._assetPrice || 0;
    const quantity = price > 0 ? amount / price : 0;

    try {
      await WininvestAPI.post('/api/transactions', {
        type: tradeMode,
        asset_symbol: view._assetSymbol,
        asset_id: view._assetId,
        asset_name: view._assetName,
        quantity: quantity,
        amount: amount
      });
      showToast(`${tradeMode === 'buy' ? 'Bought' : 'Sold'} ${fmtQty(quantity)} ${view._assetSymbol} for ${fmt$(amount)}`, 'success');
      document.getElementById('trade-amount').value = '';
      window.updateTradeSummary();

      // Refresh portfolio caches immediately
      try {
        const [portfolioRes, holdingsRes] = await Promise.all([
          WininvestAPI.get('/api/portfolio'),
          WininvestAPI.get('/api/portfolio/holdings')
        ]);
        cachedPortfolio = portfolioRes.data;
        cachedHoldings = holdingsRes.data;

        // Update sidebar portfolio values
        const sidebarVal = document.getElementById('sidebar-portfolio-value');
        if (sidebarVal) sidebarVal.textContent = fmt$(cachedPortfolio.total_value);
        const changeEl = document.getElementById('sidebar-portfolio-change');
        if (changeEl) {
          changeEl.textContent = fmtPct(cachedPortfolio.pnl_percentage);
          changeEl.className = 'sidebar-portfolio-change ' + (cachedPortfolio.total_pnl >= 0 ? 'positive' : 'negative');
        }

        // If the dashboard or portfolio view is active, update them
        if (currentView === 'dashboard') {
          renderDashboard();
        } else if (currentView === 'portfolio') {
          renderPortfolio();
        }
      } catch (cacheErr) {
        console.error('Failed to update cached portfolio:', cacheErr);
      }
    } catch (err) {
      showToast(err.message || 'Trade failed', 'error');
    }
  };

  window.executeDeposit = () => {
    const amountInput = document.getElementById('deposit-amount');
    const amount = amountInput ? parseFloat(amountInput.value) : 0;
    if (amount > 0) {
      sessionStorage.setItem('quick_deposit_amount', amount);
    }
    window.location.hash = 'deposit';
  };

  // ═══════════════════
  // PORTFOLIO VIEW
  // ═══════════════════
  async function renderPortfolio() {
    const view = document.getElementById('portfolio-view');
    view.innerHTML = `
      <div class="page-header"><h1 class="page-title">Portfolio</h1><p class="page-subtitle">Your complete asset breakdown</p></div>
      <div class="stat-cards" id="port-stats"></div>
      <div class="grid-2-1">
        <div class="data-table-wrapper">
          <div class="data-table-header"><span class="data-table-title">Holdings</span></div>
          <table class="data-table">
            <thead><tr><th>Asset</th><th>Quantity</th><th>Avg Buy</th><th>Current</th><th>Value</th><th>P&L</th></tr></thead>
            <tbody id="port-holdings"></tbody>
          </table>
        </div>
        <div class="chart-section">
          <div class="chart-title" style="margin-bottom:var(--space-4)">Allocation</div>
          <div style="height:250px"><canvas id="port-allocation-chart"></canvas></div>
        </div>
      </div>
    `;

    try {
      const [pRes, hRes] = await Promise.all([
        WininvestAPI.get('/api/portfolio'),
        WininvestAPI.get('/api/portfolio/holdings')
      ]);
      const p = pRes.data;
      const holdings = hRes.data;

      cachedPortfolio = p;
      cachedHoldings = holdings;

      document.getElementById('port-stats').innerHTML = `
        <div class="stat-card"><div class="stat-card-header"><span class="stat-card-label">Total Value</span></div><div class="stat-card-value" id="port-total-value">${fmt$(p.total_value)}</div></div>
        <div class="stat-card"><div class="stat-card-header"><span class="stat-card-label">Holdings Value</span></div><div class="stat-card-value" id="port-holdings-value">${fmt$(p.holdings_value)}</div></div>
        <div class="stat-card"><div class="stat-card-header"><span class="stat-card-label">Cash Balance</span></div><div class="stat-card-value">${fmt$(p.balance)}</div></div>
        <div class="stat-card"><div class="stat-card-header"><span class="stat-card-label">Total P&L</span></div><div class="stat-card-value ${p.total_pnl >= 0 ? 'text-positive' : 'text-negative'}" id="port-pnl-value">${fmt$(p.total_pnl)}</div></div>
      `;

      const tbody = document.getElementById('port-holdings');
      if (holdings.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:var(--space-8);color:var(--text-muted)">No holdings. Buy some crypto!</td></tr>';
      } else {
        tbody.innerHTML = holdings.map(h => `
          <tr style="cursor:pointer" onclick="window.location.hash='markets/${h.asset_id}'">
            <td><div class="asset-info"><div class="asset-details"><span class="name">${esc(h.asset_name || h.asset_symbol)}</span><span class="symbol">${h.asset_symbol}</span></div></div></td>
            <td class="mono">${fmtQty(h.quantity)}</td>
            <td class="mono">${fmt$(h.avg_buy_price)}</td>
            <td class="mono live-holding-price" data-coin-id="${h.asset_id}">${fmt$(h.current_price)}</td>
            <td class="mono live-holding-value" data-coin-id="${h.asset_id}" data-qty="${h.quantity}">${fmt$(h.current_value)}</td>
            <td class="mono live-holding-pnl ${h.pnl >= 0 ? 'text-positive' : 'text-negative'}" data-coin-id="${h.asset_id}" data-qty="${h.quantity}" data-avg-buy="${h.avg_buy_price}">${fmt$(h.pnl)} (${fmtPct(h.pnl_percentage)})</td>
          </tr>
        `).join('');

        if (typeof WininvestCharts !== 'undefined') {
          WininvestCharts.createAllocationChart('port-allocation-chart', {
            labels: holdings.map(h => h.asset_symbol),
            values: holdings.map(h => h.current_value || 0)
          });
        }
      }
    } catch { showToast('Failed to load portfolio', 'error'); }
  }

  // ═══════════════════
  // TRANSACTIONS VIEW
  // ═══════════════════
  let txnPage = 1;
  let txnFilter = '';

  async function renderTransactions() {
    const view = document.getElementById('transactions-view');
    view.innerHTML = `
      <div class="page-header"><h1 class="page-title">Transactions</h1><p class="page-subtitle">Your complete transaction history</p></div>
      <div class="filters-bar">
        <button class="filter-btn active" data-type="" onclick="filterTxns(this, '')">All</button>
        <button class="filter-btn" data-type="buy" onclick="filterTxns(this, 'buy')">Buy</button>
        <button class="filter-btn" data-type="sell" onclick="filterTxns(this, 'sell')">Sell</button>
        <button class="filter-btn" data-type="deposit" onclick="filterTxns(this, 'deposit')">Deposit</button>
        <button class="filter-btn" data-type="withdraw" onclick="filterTxns(this, 'withdraw')">Withdraw</button>
      </div>
      <div class="data-table-wrapper">
        <table class="data-table">
          <thead><tr><th>Type</th><th>Asset</th><th>Quantity</th><th>Price</th><th>Total</th><th>Date</th><th>Status</th></tr></thead>
          <tbody id="txn-tbody"></tbody>
        </table>
        <div class="pagination" id="txn-pagination"></div>
      </div>
    `;

    await fetchTransactionPage(1, '');
  }

  window.filterTxns = (btn, type) => {
    document.querySelectorAll('.filters-bar .filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    txnFilter = type;
    txnPage = 1;
    fetchTransactionPage(1, type);
  };

  async function fetchTransactionPage(page, type) {
    try {
      let url = `/api/transactions?page=${page}&limit=15`;
      if (type) url += `&type=${type}`;
      const res = await WininvestAPI.get(url);
      const { transactions, pagination } = res.data;

      const tbody = document.getElementById('txn-tbody');
      if (!transactions || transactions.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:var(--space-8);color:var(--text-muted)">No transactions found</td></tr>';
      } else {
        tbody.innerHTML = transactions.map(t => `
          <tr>
            <td><span class="badge badge-${t.type}">${t.type}</span></td>
            <td>${t.asset_symbol ? esc(t.asset_symbol) : '—'}</td>
            <td class="mono">${t.quantity ? fmtQty(t.quantity) : '—'}</td>
            <td class="mono">${t.price_at_time ? fmt$(t.price_at_time) : '—'}</td>
            <td class="mono">${fmt$(t.total_amount)}</td>
            <td style="color:var(--text-muted)">${new Date(t.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</td>
            <td><span class="badge badge-${t.status}">${t.status}</span></td>
          </tr>
        `).join('');
      }

      // Pagination
      const container = document.getElementById('txn-pagination');
      if (pagination.totalPages > 1) {
        let html = '';
        for (let p = 1; p <= pagination.totalPages; p++) {
          html += `<button class="${p === page ? 'active' : ''}" onclick="txnPage=${p};fetchTransactionPage(${p},'${txnFilter}')">${p}</button>`;
        }
        container.innerHTML = html;
      } else {
        container.innerHTML = '';
      }
    } catch { showToast('Failed to load transactions', 'error'); }
  }

  window.fetchTransactionPage = fetchTransactionPage;

  // ═══════════════════
  // WATCHLIST VIEW
  // ═══════════════════
  async function renderWatchlist() {
    const view = document.getElementById('watchlist-view');
    view.innerHTML = `
      <div class="page-header"><h1 class="page-title">Watchlist</h1><p class="page-subtitle">Track your favorite assets</p></div>
      <div class="watchlist-grid" id="watchlist-grid">
        <div class="stat-card"><div class="skeleton" style="height:120px"></div></div>
      </div>
    `;

    try {
      const res = await WininvestAPI.get('/api/watchlist');
      const items = res.data;

      const grid = document.getElementById('watchlist-grid');

      let html = items.map(item => `
        <div class="watchlist-card">
          <div class="watchlist-card-header">
            <div class="watchlist-card-asset">
              <div><div class="watchlist-card-name">${esc(item.asset_name || item.asset_symbol)}</div><div class="watchlist-card-symbol">${item.asset_symbol}</div></div>
            </div>
            <button class="watchlist-remove" onclick="removeFromWatchlist('${item.asset_id}')" title="Remove">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <div class="watchlist-card-price">${item.current_price ? fmt$(item.current_price) : '—'}</div>
          <div class="watchlist-card-change ${(item.price_change_24h || 0) >= 0 ? 'text-positive' : 'text-negative'}">${fmtPct(item.price_change_24h)}</div>
        </div>
      `).join('');

      // Add card
      html += `
        <div class="watchlist-add-card" onclick="showAddWatchlistModal()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          <span>Add Asset</span>
        </div>
      `;

      grid.innerHTML = html;
    } catch { showToast('Failed to load watchlist', 'error'); }
  }

  window.removeFromWatchlist = async (assetId) => {
    try {
      await WininvestAPI.delete(`/api/watchlist/${assetId}`);
      showToast('Removed from watchlist', 'info');
      renderWatchlist();
    } catch { showToast('Failed to remove', 'error'); }
  };

  window.showAddWatchlistModal = () => {
    const overlay = document.getElementById('modal-overlay');
    document.getElementById('modal-content').innerHTML = `
      <h3 class="modal-title">Add to Watchlist</h3>
      <div class="trade-input-group">
        <label>Search for a cryptocurrency</label>
        <input type="text" class="trade-input" id="watchlist-search-input" placeholder="e.g. Bitcoin, ETH...">
      </div>
      <div id="watchlist-search-results" style="max-height:200px;overflow-y:auto;margin-bottom:var(--space-4)"></div>
      <div class="modal-actions">
        <button class="filter-btn" onclick="document.getElementById('modal-overlay').classList.remove('open')">Cancel</button>
      </div>
    `;
    overlay.classList.add('open');

    const input = document.getElementById('watchlist-search-input');
    let debounce;
    input.addEventListener('input', () => {
      clearTimeout(debounce);
      debounce = setTimeout(async () => {
        const q = input.value.trim();
        if (q.length < 2) { document.getElementById('watchlist-search-results').innerHTML = ''; return; }
        try {
          let data;
          try {
            const res = await WininvestAPI.get(`/api/market/search?q=${encodeURIComponent(q)}`);
            data = res.data;
          } catch {
            const res = await fetch(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`);
            data = await res.json();
          }
          const coins = (data.coins || []).slice(0, 8);
          document.getElementById('watchlist-search-results').innerHTML = coins.map(c => `
            <div style="display:flex;align-items:center;gap:var(--space-3);padding:var(--space-3);cursor:pointer;border-radius:var(--radius-md);transition:background 0.15s" onmouseover="this.style.background='rgba(0,245,255,0.05)'" onmouseout="this.style.background=''" onclick="addToWatchlist('${c.id}','${(c.symbol||'').toUpperCase()}','${esc(c.name)}')">
              <img src="${c.large || c.thumb}" style="width:24px;height:24px;border-radius:50%" alt="">
              <span style="font-weight:500">${esc(c.name)}</span>
              <span class="mono" style="color:var(--text-muted);font-size:var(--text-xs)">${(c.symbol||'').toUpperCase()}</span>
            </div>
          `).join('') || '<p style="color:var(--text-muted);padding:var(--space-3)">No results</p>';
        } catch { /* silent */ }
      }, 300);
    });
    input.focus();
  };

  window.addToWatchlist = async (assetId, symbol, name) => {
    try {
      await WininvestAPI.post('/api/watchlist', { asset_id: assetId, asset_symbol: symbol, asset_name: name });
      showToast(`${name} added to watchlist!`, 'success');
      document.getElementById('modal-overlay').classList.remove('open');
      renderWatchlist();
    } catch (err) { showToast(err.message || 'Failed to add', 'error'); }
  };

  // ═══════════════════
  // SETTINGS VIEW
  // ═══════════════════
  async function renderSettings() {
    const view = document.getElementById('settings-view');
    view.innerHTML = '<div class="page-header"><h1 class="page-title">Settings</h1><p class="page-subtitle">Manage your account</p></div><div class="skeleton" style="height:200px"></div>';

    try {
      const res = await WininvestAPI.get('/api/user/profile');
      const user = res.data;
      const settings = user.settings || {};

      view.innerHTML = `
        <div class="page-header"><h1 class="page-title">Settings</h1><p class="page-subtitle">Manage your account and preferences</p></div>
        <div class="settings-grid">
          <div class="settings-section">
            <div class="settings-title">Profile</div>
            <div class="settings-form-group">
              <label>Full Name</label>
              <input type="text" class="settings-input" id="settings-name" value="${esc(user.full_name || '')}">
            </div>
            <div class="settings-form-group">
              <label>Email</label>
              <input type="email" class="settings-input" id="settings-email" value="${esc(user.email || '')}">
            </div>
            <button class="btn-save" onclick="saveProfile()">Save Changes</button>
          </div>
          <div class="settings-section">
            <div class="settings-title">Change Password</div>
            <div class="settings-form-group">
              <label>Current Password</label>
              <input type="password" class="settings-input" id="settings-current-pw">
            </div>
            <div class="settings-form-group">
              <label>New Password</label>
              <input type="password" class="settings-input" id="settings-new-pw">
            </div>
            <button class="btn-save" onclick="changePassword()">Update Password</button>
          </div>
          <div class="settings-section full-width">
            <div class="settings-title">Notifications</div>
            <div class="settings-row">
              <div><div class="settings-row-label">Email Notifications</div><div class="settings-row-desc">Receive updates about your account</div></div>
              <label class="toggle"><input type="checkbox" id="set-notif-email" ${settings.notifications_email !== false ? 'checked' : ''} onchange="saveSetting('notifications_email', this.checked)"><span class="toggle-slider"></span></label>
            </div>
            <div class="settings-row">
              <div><div class="settings-row-label">Price Alerts</div><div class="settings-row-desc">Get notified about significant price changes</div></div>
              <label class="toggle"><input type="checkbox" id="set-notif-price" ${settings.notifications_price_alerts !== false ? 'checked' : ''} onchange="saveSetting('notifications_price_alerts', this.checked)"><span class="toggle-slider"></span></label>
            </div>
            <div class="settings-row">
              <div><div class="settings-row-label">Portfolio Updates</div><div class="settings-row-desc">Daily summary of your portfolio performance</div></div>
              <label class="toggle"><input type="checkbox" id="set-notif-portfolio" ${settings.notifications_portfolio !== false ? 'checked' : ''} onchange="saveSetting('notifications_portfolio', this.checked)"><span class="toggle-slider"></span></label>
            </div>
          </div>
          <div class="settings-section">
            <div class="settings-title" style="color:var(--red)">Danger Zone</div>
            <p style="font-size:var(--text-sm);color:var(--text-secondary);margin-bottom:var(--space-4)">Permanently delete your account and all data.</p>
            <button class="btn-danger" onclick="showToast('Contact support to delete your account', 'info')">Delete Account</button>
          </div>
        </div>
      `;
    } catch { showToast('Failed to load settings', 'error'); }
  }

  window.saveProfile = async () => {
    const name = document.getElementById('settings-name').value.trim();
    const email = document.getElementById('settings-email').value.trim();
    if (!name || !email) return showToast('Name and email are required', 'error');

    try {
      const res = await WininvestAPI.put('/api/user/profile', { full_name: name, email });
      sessionStorage.setItem('wi_user', JSON.stringify(res.data));
      initUI();
      showToast('Profile updated!', 'success');
    } catch (err) { showToast(err.message || 'Update failed', 'error'); }
  };

  window.changePassword = async () => {
    const current = document.getElementById('settings-current-pw').value;
    const newPw = document.getElementById('settings-new-pw').value;
    if (!current || !newPw) return showToast('Both fields required', 'error');

    try {
      await WininvestAPI.put('/api/user/password', { current_password: current, new_password: newPw });
      showToast('Password updated!', 'success');
      document.getElementById('settings-current-pw').value = '';
      document.getElementById('settings-new-pw').value = '';
    } catch (err) { showToast(err.message || 'Password change failed', 'error'); }
  };

  window.saveSetting = async (key, value) => {
    try {
      await WininvestAPI.put('/api/user/settings', { [key]: value });
    } catch { showToast('Failed to save setting', 'error'); }
  };

  // ═══════════════════
  // DEPOSIT VIEW
  // ═══════════════════
  async function renderDeposit() {
    const view = document.getElementById('deposit-view');
    view.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">Deposit Funds</h1>
        <p class="page-subtitle">Send crypto to fund your investment cash balance</p>
      </div>
      <div class="skeleton" style="height:300px"></div>
    `;

    try {
      const methodsRes = await WininvestAPI.get('/api/payments/methods');
      const historyRes = await WininvestAPI.get('/api/payments/deposits');
      
      const methods = methodsRes.data || [];
      const history = historyRes.data || [];

      const quickAmount = sessionStorage.getItem('quick_deposit_amount') || '';
      sessionStorage.removeItem('quick_deposit_amount');

      if (methods.length === 0) {
        view.innerHTML = `
          <div class="page-header">
            <h1 class="page-title">Deposit Funds</h1>
            <p class="page-subtitle">Send crypto to fund your investment cash balance</p>
          </div>
          <div class="glass" style="padding:var(--space-6); text-align:center;">
            <p style="color:var(--text-secondary)">No deposit methods are currently configured by the platform. Please check back later.</p>
          </div>
        `;
        return;
      }

      let methodsHTML = methods.map((m) => {
        return `
          <div class="glass payment-card" id="deposit-card-${m.id}" onclick="selectDepositMethod('${m.id}')" style="cursor:pointer; transition: all 0.25s var(--ease-out);">
            <div class="payment-card-header" style="display:flex; justify-content:space-between; align-items:center;">
              <div class="coin-badge" style="display:flex; align-items:center; gap:var(--space-3);">
                <div class="coin-icon-circle" style="background:${m.color || '#fff'}; width:32px; height:32px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-family:var(--font-heading); font-weight:800; color:var(--bg-primary); font-size:var(--text-sm);">${m.symbol}</div>
                <div class="coin-info">
                  <h3 style="font-family:var(--font-heading); font-size:var(--text-base);">${esc(m.name)}</h3>
                  <span style="font-size:var(--text-xs); color:var(--text-secondary);">${esc(m.network)}</span>
                </div>
              </div>
            </div>
            
            <div class="deposit-details" id="deposit-details-${m.id}" style="display:none; margin-top:var(--space-4); border-top:1px solid var(--border); padding-top:var(--space-4);">
              <div class="payment-qr-container" style="display:flex; justify-content:center; margin-bottom:var(--space-4);">
                <div id="qr-${m.id}" class="payment-qr" style="background:#fff; padding:8px; border-radius:var(--radius-md); display:inline-block;"></div>
              </div>
              <div class="form-group" style="margin-bottom:var(--space-4)">
                <label style="font-size:var(--text-xs); color:var(--text-secondary); display:block; margin-bottom:var(--space-1); font-family:var(--font-heading);">Wallet Address</label>
                <div style="display:flex; gap:var(--space-2)">
                  <input type="text" class="settings-input" id="addr-${m.id}" value="${m.address}" readonly style="font-family:var(--font-mono); font-size:var(--text-xs); flex:1; background:var(--bg-input); border:1px solid var(--border); padding:var(--space-2); border-radius:var(--radius-sm);">
                  <button class="filter-btn" onclick="event.stopPropagation(); copyDepositAddress('${m.id}')" style="background:var(--cyan-subtle); color:var(--cyan); border:1px solid var(--cyan-border); padding:0 var(--space-3); font-family:var(--font-heading); font-size:var(--text-xs); text-transform:uppercase; border-radius:var(--radius-sm);">Copy</button>
                </div>
              </div>
              
              <div style="border-top:1px dashed var(--border); margin:var(--space-4) 0; padding-top:var(--space-4);">
                <h4 style="font-family:var(--font-heading); font-size:var(--text-xs); color:var(--cyan); margin-bottom:var(--space-3); text-transform:uppercase;">Submit Payment Notification</h4>
                <div class="form-group" style="margin-bottom:var(--space-3)">
                  <label style="font-size:var(--text-xs); color:var(--text-secondary); display:block; margin-bottom:var(--space-1);">Amount to Deposit (USD)</label>
                  <input type="number" step="0.01" min="1" class="settings-input" id="notify-amount-${m.id}" placeholder="e.g. 500" value="${quickAmount}" onclick="event.stopPropagation()" style="width:100%; background:var(--bg-input); border:1px solid var(--border); padding:var(--space-2); border-radius:var(--radius-sm);">
                </div>
                <div class="form-group" style="margin-bottom:var(--space-3)">
                  <label style="font-size:var(--text-xs); color:var(--text-secondary); display:block; margin-bottom:var(--space-1);">Transaction Hash / Reference (Optional)</label>
                  <input type="text" class="settings-input" id="notify-hash-${m.id}" placeholder="Enter TX hash to speed up review" onclick="event.stopPropagation()" style="width:100%; background:var(--bg-input); border:1px solid var(--border); padding:var(--space-2); border-radius:var(--radius-sm);">
                </div>
                <button class="btn-save" onclick="event.stopPropagation(); submitDepositNotification('${m.id}')" style="width:100%; padding:var(--space-2); font-size:var(--text-xs);">Confirm Deposit Sent</button>
              </div>
            </div>
          </div>
        `;
      }).join('');

      let historyHTML = `
        <div class="table-container" style="margin-top:var(--space-4)">
          <table>
            <thead>
              <tr>
                <th>Coin</th>
                <th>USD Amount</th>
                <th>Tx Hash</th>
                <th>Date</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
      `;

      if (history.length === 0) {
        historyHTML += `<tr><td colspan="5" style="text-align:center; color:var(--text-secondary); padding:var(--space-4)">No deposit history yet.</td></tr>`;
      } else {
        historyHTML += history.map(h => {
          const coinName = `${h.asset_name || h.asset_symbol} (${h.asset_symbol})`;
          const amountStr = fmt$(h.total_amount);
          const dateStr = new Date(h.created_at).toLocaleString();
          let hashStr = '<em style="color:var(--text-muted)">None</em>';
          if (h.tx_hash) {
            const displayHash = h.tx_hash.length > 12 ? h.tx_hash.slice(0, 6) + '...' + h.tx_hash.slice(-6) : h.tx_hash;
            hashStr = `<span style="font-family:var(--font-mono); color:var(--cyan); cursor:pointer;" onclick="navigator.clipboard.writeText('${h.tx_hash}'); showToast('Hash copied!')">${displayHash}</span>`;
          }
          let statusBadge = '';
          if (h.status === 'pending') statusBadge = `<span class="badge badge-pending">Pending</span>`;
          else if (h.status === 'completed') statusBadge = `<span class="badge badge-completed">Success</span>`;
          else statusBadge = `<span class="badge badge-failed">Failed</span>`;

          return `
            <tr>
              <td>${esc(coinName)}</td>
              <td class="mono" style="font-weight:500">${amountStr}</td>
              <td>${hashStr}</td>
              <td>${dateStr}</td>
              <td>${statusBadge}</td>
            </tr>
          `;
        }).join('');
      }

      historyHTML += `</tbody></table></div>`;

      view.innerHTML = `
        <div class="page-header">
          <h1 class="page-title">Deposit Funds</h1>
          <p class="page-subtitle">Select a cryptocurrency to view details and submit a deposit notification</p>
        </div>
        
        <div class="glass" style="padding:var(--space-4); margin-bottom:var(--space-6); border-left:4px solid var(--cyan)">
          <h4 style="font-family:var(--font-heading); font-size:var(--text-xs); color:var(--cyan); text-transform:uppercase; margin-bottom:var(--space-1)">Instructions</h4>
          <p style="font-size:var(--text-sm); color:var(--text-secondary)">
            1. Select your preferred cryptocurrency from the cards below.<br>
            2. Copy the displayed address or scan the QR code to transfer the funds from your personal wallet.<br>
            3. Fill in the deposit amount and optional blockchain Tx Hash, then click "Confirm Deposit Sent". Our administrators will verify and credit your balance shortly.
          </p>
        </div>

        <div class="payment-grid" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:var(--space-6); margin-bottom:var(--space-8);">
          ${methodsHTML}
        </div>

        <div class="glass" style="padding:var(--space-6)">
          <h3 style="font-family:var(--font-heading); font-size:var(--text-base); color:var(--cyan); margin-bottom:var(--space-2);">Deposit Verification Ledger</h3>
          <p style="font-size:var(--text-xs); color:var(--text-secondary); margin-bottom:var(--space-4);">Pending deposits require admin manual approval before they are credited to your active wallet balance.</p>
          ${historyHTML}
        </div>
      `;

      methods.forEach(m => {
        const qrEl = document.getElementById(`qr-${m.id}`);
        if (qrEl) {
          qrEl.innerHTML = '';
          new QRCode(qrEl, {
            text: m.address,
            width: 120,
            height: 120,
            colorDark : "#080b14",
            colorLight : "#ffffff",
            correctLevel : QRCode.CorrectLevel.H
          });
        }
      });

    } catch (err) {
      console.error(err);
      showToast('Failed to load deposit gateway details', 'error');
    }
  }

  window.selectDepositMethod = (id) => {
    document.querySelectorAll('.deposit-details').forEach(el => {
      if (el.id !== `deposit-details-${id}`) {
        el.style.display = 'none';
      }
    });
    document.querySelectorAll('.payment-card').forEach(el => {
      if (el.id !== `deposit-card-${id}`) {
        el.style.boxShadow = 'none';
        el.style.borderColor = 'var(--glass-border)';
      }
    });

    const details = document.getElementById(`deposit-details-${id}`);
    const card = document.getElementById(`deposit-card-${id}`);

    if (details.style.display === 'none') {
      details.style.display = 'block';
      card.style.borderColor = 'var(--cyan)';
      card.style.boxShadow = 'var(--glow-cyan)';
      
      anime({
        targets: details,
        opacity: [0, 1],
        translateY: [-10, 0],
        duration: 300,
        easing: 'easeOutQuad'
      });
    } else {
      details.style.display = 'none';
      card.style.boxShadow = 'none';
      card.style.borderColor = 'var(--glass-border)';
    }
  };

  window.copyDepositAddress = (id) => {
    const input = document.getElementById(`addr-${id}`);
    if (input) {
      navigator.clipboard.writeText(input.value);
      showToast('Wallet address copied to clipboard!', 'success');
    }
  };

  window.submitDepositNotification = async (methodId) => {
    const amountVal = document.getElementById(`notify-amount-${methodId}`).value;
    const hashVal = document.getElementById(`notify-hash-${methodId}`).value.trim();

    if (!amountVal || parseFloat(amountVal) <= 0) {
      return showToast('Please enter a valid deposit amount', 'error');
    }

    try {
      const res = await WininvestAPI.post('/api/payments/deposit', {
        method_id: methodId,
        amount_usd: parseFloat(amountVal),
        tx_hash: hashVal
      });

      if (res.error) {
        showToast(res.message, 'error');
      } else {
        showToast('Notification sent! Awaiting verification.', 'success');
        renderDeposit();
      }
    } catch (err) {
      showToast(err.message || 'Failed to submit notification', 'error');
    }
  };

})();
