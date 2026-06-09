// ═══════════════════════════════════════
// NexusVault — Chart Factory Module
// Reusable Chart.js configurations
// Theme: Electric Cyan + Plasma Gold
// ═══════════════════════════════════════

const WininvestCharts = (() => {
  // Chart instance registry
  const _instances = {};

  // Theme colors
  const C = {
    cyan:       '#00F5FF',
    cyanDim:    '#00C4CC',
    cyanAlpha:  'rgba(0, 245, 255, 0.15)',
    gold:       '#FFD700',
    goldDim:    '#C9A800',
    goldAlpha:  'rgba(255, 215, 0, 0.15)',
    green:      '#00FF88',
    greenDim:   '#00CC6A',
    red:        '#FF3366',
    redDim:     '#CC2952',
    purple:     '#A855F7',
    blue:       '#3B82F6',
    text:       '#8892B0',
    textLight:  '#F0F4FF',
    grid:       'rgba(255, 255, 255, 0.04)',
    gridLight:  'rgba(255, 255, 255, 0.08)',
    tooltip:    '#0D1321',
    bg:         '#080B14'
  };

  // Color palette for pie/donut charts
  const PALETTE = [C.cyan, C.gold, C.green, C.purple, C.blue, C.red, '#F97316', '#EC4899', '#14B8A6', '#6366F1'];

  /**
   * Destroy existing chart and create fresh canvas context
   */
  function _getCtx(canvasId) {
    if (_instances[canvasId]) {
      _instances[canvasId].destroy();
      delete _instances[canvasId];
    }
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;
    return canvas.getContext('2d');
  }

  /**
   * Store chart instance
   */
  function _store(canvasId, chart) {
    _instances[canvasId] = chart;
    return chart;
  }

  /**
   * Create gradient fill for line charts
   */
  function _gradient(ctx, color, height = 300) {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    const rgb = _hexToRgb(color);
    grad.addColorStop(0, `rgba(${rgb}, 0.3)`);
    grad.addColorStop(0.5, `rgba(${rgb}, 0.08)`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    return grad;
  }

  function _hexToRgb(hex) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `${r},${g},${b}`;
  }

  // ─────────────────────────────────────
  // Portfolio Line Chart
  // ─────────────────────────────────────
  function createPortfolioChart(canvasId, data, options = {}) {
    const ctx = _getCtx(canvasId);
    if (!ctx) return null;

    const labels = data.labels || [];
    const values = data.values || [];

    const chart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: options.label || 'Portfolio Value',
          data: values,
          borderColor: C.cyan,
          borderWidth: 2,
          backgroundColor: _gradient(ctx, C.cyan),
          fill: true,
          tension: 0.4,
          pointRadius: 0,
          pointHoverRadius: 6,
          pointHoverBackgroundColor: C.cyan,
          pointHoverBorderColor: C.bg,
          pointHoverBorderWidth: 3
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: C.tooltip,
            titleColor: C.textLight,
            bodyColor: C.cyan,
            bodyFont: { family: "'IBM Plex Mono', monospace", size: 14, weight: '600' },
            borderColor: 'rgba(0,245,255,0.2)',
            borderWidth: 1,
            padding: 12,
            displayColors: false,
            callbacks: {
              label: (ctx) => `$${ctx.parsed.y.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
            }
          }
        },
        scales: {
          x: {
            grid: { color: C.grid, drawBorder: false },
            ticks: { color: C.text, font: { size: 11 }, maxTicksLimit: 8 },
            border: { display: false }
          },
          y: {
            grid: { color: C.grid, drawBorder: false },
            ticks: {
              color: C.text,
              font: { family: "'IBM Plex Mono', monospace", size: 11 },
              callback: (v) => '$' + (v >= 1000 ? (v / 1000).toFixed(0) + 'K' : v.toFixed(0))
            },
            border: { display: false }
          }
        },
        animation: {
          duration: 1200,
          easing: 'easeOutQuart'
        }
      }
    });

    return _store(canvasId, chart);
  }

  // ─────────────────────────────────────
  // Allocation Doughnut Chart
  // ─────────────────────────────────────
  function createAllocationChart(canvasId, data) {
    const ctx = _getCtx(canvasId);
    if (!ctx) return null;

    const labels = data.labels || [];
    const values = data.values || [];
    const colors = labels.map((_, i) => PALETTE[i % PALETTE.length]);

    const chart = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{
          data: values,
          backgroundColor: colors.map(c => c + '33'),
          borderColor: colors,
          borderWidth: 2,
          hoverBackgroundColor: colors.map(c => c + '66'),
          hoverBorderWidth: 3
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '72%',
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: C.tooltip,
            titleColor: C.textLight,
            bodyColor: C.textLight,
            bodyFont: { family: "'IBM Plex Mono', monospace" },
            borderColor: 'rgba(0,245,255,0.2)',
            borderWidth: 1,
            padding: 12,
            callbacks: {
              label: (ctx) => {
                const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
                const pct = ((ctx.parsed / total) * 100).toFixed(1);
                return `${ctx.label}: $${ctx.parsed.toLocaleString()} (${pct}%)`;
              }
            }
          }
        },
        animation: {
          animateRotate: true,
          duration: 1000,
          easing: 'easeOutQuart'
        }
      }
    });

    return _store(canvasId, chart);
  }

  // ─────────────────────────────────────
  // Mini Sparkline
  // ─────────────────────────────────────
  function createSparkline(canvasId, data, isPositive = true) {
    const ctx = _getCtx(canvasId);
    if (!ctx) return null;

    const color = isPositive ? C.green : C.red;

    const chart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: data.map((_, i) => i),
        datasets: [{
          data,
          borderColor: color,
          borderWidth: 1.5,
          backgroundColor: 'transparent',
          fill: false,
          tension: 0.4,
          pointRadius: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: {
          x: { display: false },
          y: { display: false }
        },
        animation: { duration: 800 }
      }
    });

    return _store(canvasId, chart);
  }

  // ─────────────────────────────────────
  // Asset Detail Chart (with volume)
  // ─────────────────────────────────────
  function createAssetChart(canvasId, data, options = {}) {
    const ctx = _getCtx(canvasId);
    if (!ctx) return null;

    const prices = data.prices || [];
    const volumes = data.volumes || [];
    const labels = data.labels || prices.map((_, i) => i);

    const datasets = [{
      label: 'Price',
      data: prices,
      borderColor: C.cyan,
      borderWidth: 2,
      backgroundColor: _gradient(ctx, C.cyan, 400),
      fill: true,
      tension: 0.3,
      pointRadius: 0,
      pointHoverRadius: 5,
      pointHoverBackgroundColor: C.cyan,
      yAxisID: 'y'
    }];

    if (volumes.length > 0) {
      datasets.push({
        label: 'Volume',
        data: volumes,
        type: 'bar',
        backgroundColor: 'rgba(0, 245, 255, 0.08)',
        borderColor: 'transparent',
        yAxisID: 'y1',
        barPercentage: 0.8
      });
    }

    const chart = new Chart(ctx, {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: C.tooltip,
            titleColor: C.textLight,
            bodyFont: { family: "'IBM Plex Mono', monospace" },
            borderColor: 'rgba(0,245,255,0.2)',
            borderWidth: 1,
            padding: 12,
            callbacks: {
              label: (ctx) => {
                if (ctx.dataset.label === 'Price') {
                  return `Price: $${ctx.parsed.y.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
                }
                return `Vol: $${(ctx.parsed.y / 1e6).toFixed(1)}M`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { color: C.grid, drawBorder: false },
            ticks: {
              color: C.text,
              font: { size: 10 },
              maxTicksLimit: options.maxTicks || 10
            },
            border: { display: false }
          },
          y: {
            position: 'left',
            grid: { color: C.grid, drawBorder: false },
            ticks: {
              color: C.text,
              font: { family: "'IBM Plex Mono', monospace", size: 11 },
              callback: (v) => '$' + v.toLocaleString()
            },
            border: { display: false }
          },
          y1: {
            position: 'right',
            display: volumes.length > 0,
            grid: { display: false },
            ticks: { display: false },
            border: { display: false }
          }
        },
        animation: { duration: 1000, easing: 'easeOutQuart' }
      }
    });

    return _store(canvasId, chart);
  }

  // ─────────────────────────────────────
  // Destroy a specific chart
  // ─────────────────────────────────────
  function destroy(canvasId) {
    if (_instances[canvasId]) {
      _instances[canvasId].destroy();
      delete _instances[canvasId];
    }
  }

  // ─────────────────────────────────────
  // Destroy all charts
  // ─────────────────────────────────────
  function destroyAll() {
    Object.keys(_instances).forEach(id => {
      _instances[id].destroy();
      delete _instances[id];
    });
  }

  // ─────────────────────────────────────
  // Set global Chart.js defaults
  // ─────────────────────────────────────
  function applyDefaults() {
    if (typeof Chart === 'undefined') return;
    Chart.defaults.font.family = "'Inter', sans-serif";
    Chart.defaults.color = C.text;
    Chart.defaults.responsive = true;
  }

  // Apply on load
  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', applyDefaults);
  }

  function getInstance(canvasId) {
    return _instances[canvasId];
  }

  return {
    createPortfolioChart,
    createAllocationChart,
    createSparkline,
    createAssetChart,
    getInstance,
    destroy,
    destroyAll,
    applyDefaults,
    COLORS: C,
    PALETTE
  };
})();

// Make available globally
window.WininvestCharts = WininvestCharts;
