// ═══════════════════════════════════════
// NexusVault — Landing Page JavaScript
// ═══════════════════════════════════════
(function () {
  'use strict';

  // ── Helpers ──
  function formatCurrency(n) {
    if (n == null) return '$0.00';
    return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function formatCompact(n) {
    if (n == null) return '0';
    if (n >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + n.toFixed(2);
  }
  function formatPercent(n) {
    if (n == null) return '0.00%';
    const sign = n >= 0 ? '+' : '';
    return sign + n.toFixed(2) + '%';
  }

  // ── State ──
  let allMarketData = [];
  let currentPage = 1;
  const perPage = 20;
  let currentTab = 'all';

  // ── Nav Scroll ──
  const nav = document.getElementById('main-nav');
  if (nav) {
    window.addEventListener('scroll', () => {
      nav.classList.toggle('scrolled', window.scrollY > 50);
    }, { passive: true });
  }

  // ── Mobile Nav ──
  const navToggle = document.getElementById('nav-toggle');
  const mobileNav = document.getElementById('mobile-nav');
  const mobileNavClose = document.getElementById('mobile-nav-close');

  if (navToggle && mobileNav) {
    navToggle.addEventListener('click', () => {
      mobileNav.classList.add('open');
      document.body.style.overflow = 'hidden';
    });
    if (mobileNavClose) {
      mobileNavClose.addEventListener('click', () => {
        mobileNav.classList.remove('open');
        document.body.style.overflow = '';
      });
    }
    mobileNav.querySelectorAll('a').forEach(a => {
      a.addEventListener('click', () => {
        mobileNav.classList.remove('open');
        document.body.style.overflow = '';
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        mobileNav.classList.remove('open');
        document.body.style.overflow = '';
      }
    });
  }

  // ── Anime.js Hero Animations ──
  document.addEventListener('DOMContentLoaded', () => {
    if (typeof anime === 'undefined') return;

    anime.timeline({ easing: 'easeOutExpo' })
      .add({
        targets: '.hero-badge',
        opacity: [0, 1],
        translateY: [20, 0],
        duration: 600
      })
      .add({
        targets: '.hero-title',
        opacity: [0, 1],
        translateY: [40, 0],
        duration: 800
      }, '-=400')
      .add({
        targets: '.hero-subtitle',
        opacity: [0, 1],
        translateY: [30, 0],
        duration: 600
      }, '-=500')
      .add({
        targets: '.hero-actions > *',
        opacity: [0, 1],
        translateY: [20, 0],
        delay: anime.stagger(100),
        duration: 500
      }, '-=300')
      .add({
        targets: '.trust-item',
        opacity: [0, 1],
        translateY: [20, 0],
        delay: anime.stagger(80),
        duration: 500
      }, '-=200');
  });

  // ── Stat Counter Animation ──
  document.addEventListener('DOMContentLoaded', () => {
    if (typeof anime === 'undefined') return;

    const statNumbers = document.querySelectorAll('.stat-number');
    if (!statNumbers.length) return;

    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const el = entry.target;
          const target = parseFloat(el.dataset.target);
          const prefix = el.dataset.prefix || '';
          const suffix = el.dataset.suffix || '';
          const decimals = target % 1 !== 0 ? 1 : 0;

          anime({
            targets: { val: 0 },
            val: target,
            duration: 2500,
            easing: 'easeOutExpo',
            update: (anim) => {
              const current = anim.animations[0].currentValue;
              let display;
              if (target >= 1000) {
                display = (parseFloat(current) / 1000).toFixed(decimals) + 'K';
              } else {
                display = parseFloat(current).toFixed(decimals);
              }
              el.textContent = prefix + display + suffix;
            }
          });

          observer.unobserve(el);
        }
      });
    }, { threshold: 0.4 });

    statNumbers.forEach(el => observer.observe(el));
  });

  // ── Fetch Market Data ──
  async function fetchMarketData(page = 1) {
    const tbody = document.getElementById('market-table-body');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="9" class="market-loading">Loading market data...</td></tr>';

    try {
      const res = await fetch(`/api/market/prices?page=${page}&per_page=${perPage}`);
      const json = await res.json();

      if (!json.data || !Array.isArray(json.data)) {
        throw new Error('Invalid data');
      }

      allMarketData = json.data;
      renderMarketTable(allMarketData);
      renderPagination(page);
    } catch (err) {
      console.error('Market data error:', err);
      // Fallback: try CoinGecko directly
      try {
        const res = await fetch(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${perPage}&page=${page}&sparkline=true&price_change_percentage=24h,7d`);
        const data = await res.json();
        allMarketData = data;
        renderMarketTable(data);
        renderPagination(page);
      } catch {
        tbody.innerHTML = '<tr><td colspan="9" class="market-error">Failed to load market data. Please try again later.</td></tr>';
      }
    }
  }

  function renderMarketTable(data) {
    const tbody = document.getElementById('market-table-body');
    if (!tbody || !data) return;

    tbody.innerHTML = data.map((coin, i) => {
      const rank = (currentPage - 1) * perPage + i + 1;
      const change24h = coin.price_change_percentage_24h;
      const change7d = coin.price_change_percentage_7d_in_currency;
      const changeClass24 = change24h >= 0 ? 'change-positive' : 'change-negative';
      const changeClass7d = change7d >= 0 ? 'change-positive' : 'change-negative';
      const sparkId = `spark-${coin.id}`;

      return `
        <tr data-coin-id="${coin.id}">
          <td>${rank}</td>
          <td>
            <div class="asset-cell">
              <img src="${coin.image}" alt="${coin.name}" loading="lazy">
              <span class="asset-name">${coin.name}</span>
              <span class="asset-symbol">${coin.symbol}</span>
            </div>
          </td>
          <td class="price-cell">${formatCurrency(coin.current_price)}</td>
          <td class="${changeClass24}">${formatPercent(change24h)}</td>
          <td class="${changeClass7d}">${formatPercent(change7d)}</td>
          <td class="price-cell">${formatCompact(coin.market_cap)}</td>
          <td class="price-cell">${formatCompact(coin.total_volume)}</td>
          <td class="sparkline-cell"><div style="position:relative; width:80px; height:32px;"><canvas id="${sparkId}"></canvas></div></td>
          <td style="text-align:center"><a href="dashboard.html#markets/${coin.id}" class="btn-trade">Trade</a></td>
        </tr>
      `;
    }).join('');

    // Render sparklines
    if (typeof WininvestCharts !== 'undefined') {
      data.forEach(coin => {
        if (coin.sparkline_in_7d && coin.sparkline_in_7d.price) {
          const isPositive = coin.price_change_percentage_7d_in_currency >= 0;
          WininvestCharts.createSparkline(`spark-${coin.id}`, coin.sparkline_in_7d.price, isPositive);
        }
      });
    }
  }

  function renderPagination(current) {
    const container = document.getElementById('market-pagination');
    if (!container) return;

    const totalPages = 5; // CoinGecko free tier pages
    let html = '';

    for (let p = 1; p <= totalPages; p++) {
      html += `<button class="page-btn ${p === current ? 'active' : ''}" data-page="${p}">${p}</button>`;
    }

    container.innerHTML = html;
    container.querySelectorAll('.page-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        currentPage = parseInt(btn.dataset.page);
        fetchMarketData(currentPage);
        document.getElementById('markets').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  // ── Market Tabs ──
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.market-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.market-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        currentTab = tab.dataset.tab;

        if (currentTab === 'all') {
          renderMarketTable(allMarketData);
        } else if (currentTab === 'gainers') {
          const sorted = [...allMarketData].sort((a, b) => (b.price_change_percentage_24h || 0) - (a.price_change_percentage_24h || 0));
          renderMarketTable(sorted.slice(0, 10));
        } else if (currentTab === 'trending') {
          const sorted = [...allMarketData].sort((a, b) => (b.total_volume || 0) - (a.total_volume || 0));
          renderMarketTable(sorted.slice(0, 10));
        }
      });
    });
  });

  // ── Market Search ──
  document.addEventListener('DOMContentLoaded', () => {
    const searchInput = document.getElementById('market-search');
    if (!searchInput) return;

    let debounce;
    searchInput.addEventListener('input', () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        const q = searchInput.value.toLowerCase().trim();
        if (!q) {
          renderMarketTable(allMarketData);
          return;
        }
        const filtered = allMarketData.filter(c =>
          c.name.toLowerCase().includes(q) || c.symbol.toLowerCase().includes(q)
        );
        renderMarketTable(filtered);
      }, 200);
    });
  });

  // ── Ticker Tape ──
  async function fetchTickerData() {
    const track = document.getElementById('ticker-track');
    if (!track) return;

    try {
      let data;
      try {
        const res = await fetch('/api/market/prices?per_page=12&page=1');
        const json = await res.json();
        data = json.data;
      } catch {
        const res = await fetch('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=12&page=1');
        data = await res.json();
      }

      if (!data || !data.length) return;

      const items = data.map(coin => {
        const change = coin.price_change_percentage_24h || 0;
        const cls = change >= 0 ? 'positive' : 'negative';
        return `
          <div class="ticker-item">
            <img src="${coin.image}" alt="${coin.symbol}">
            <span class="ticker-symbol">${coin.symbol.toUpperCase()}</span>
            <span class="ticker-price">${formatCurrency(coin.current_price)}</span>
            <span class="ticker-change ${cls}">${formatPercent(change)}</span>
          </div>
        `;
      }).join('');

      // Duplicate for seamless loop
      track.innerHTML = items + items;
    } catch (err) {
      console.error('Ticker error:', err);
    }
  }

  // ── Scroll Reveal ──
  document.addEventListener('DOMContentLoaded', () => {
    const reveals = document.querySelectorAll('.scroll-reveal');
    if (!reveals.length) return;

    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('revealed');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });

    reveals.forEach(el => observer.observe(el));
  });

  // ── Smooth Scroll ──
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('a[href^="#"]').forEach(link => {
      link.addEventListener('click', (e) => {
        const id = link.getAttribute('href');
        if (id === '#') return;
        const target = document.querySelector(id);
        if (target) {
          e.preventDefault();
          const offset = 80;
          const y = target.getBoundingClientRect().top + window.scrollY - offset;
          window.scrollTo({ top: y, behavior: 'smooth' });
        }
      });
    });
  });

  // ── Init ──
  document.addEventListener('DOMContentLoaded', () => {
    fetchMarketData(1);
    fetchTickerData();
  });

})();
