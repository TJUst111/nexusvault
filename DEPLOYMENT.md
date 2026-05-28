# NexVault – Deployment Guide

## Project Structure

```
Investmentweb/
├── index.html          ← Landing / marketing page
├── login.html          ← Sign-in page
├── register.html       ← Create account page
├── dashboard.html      ← Main app (all sections rendered by JS)
├── css/
│   ├── variables.css   ← Design tokens (colours, spacing, fonts)
│   ├── landing.css     ← Landing page styles
│   ├── auth.css        ← Login / register styles
│   └── app.css         ← Dashboard app styles
├── js/
│   ├── landing.js      ← Landing page interactions
│   ├── auth.js         ← Auth form handling + localStorage session
│   ├── charts.js       ← Chart.js configurations
│   └── app.js          ← Dashboard SPA router + all page logic
└── DEPLOYMENT.md       ← This file
```

---

## How to Test Locally (Right Now)

This is a **pure static website** — no server required for local testing.

1. Open `index.html` in any modern browser (Chrome, Edge, Firefox, Safari).
2. Click **Get Started Free** → fills out the register form → lands on the dashboard.
3. To log back in, use any email you registered with. The password check is demo-mode only; any well-formed email gets through.
4. A demo shortcut: use `demo@nexvault.com` as the login email.

> **Note:** `localStorage` is used to persist the session between page loads. Clearing browser storage logs you out.

---

## Deployment Options

### Option 1 — Netlify (Recommended · Free)

The simplest production deployment with HTTPS, CDN, and custom domain support.

1. Go to [https://netlify.com](https://netlify.com) and create a free account.
2. From the Netlify dashboard click **"Add new site" → "Deploy manually"**.
3. Drag and drop the entire `Investmentweb` folder onto the upload area.
4. Netlify gives you a live URL immediately (e.g. `https://nexvault-demo.netlify.app`).
5. To use a custom domain: **Site settings → Domain management → Add custom domain**.

**For auto-deploy from GitHub:**
1. Push the `Investmentweb` folder to a GitHub repository.
2. In Netlify: **"Add new site" → "Import from Git"** → connect your repo.
3. Every `git push` auto-deploys the site.

---

### Option 2 — Vercel (Free)

1. Install Vercel CLI: `npm install -g vercel`
2. Run `vercel` inside the `Investmentweb` folder and follow the prompts.
3. Or connect via [https://vercel.com](https://vercel.com) using the GitHub import flow (same as Netlify above).

---

### Option 3 — GitHub Pages (Free)

1. Push the folder to a GitHub repo.
2. Go to repo **Settings → Pages → Source: Deploy from branch → `main` / `root`**.
3. Site goes live at `https://yourusername.github.io/repo-name/`.

---

### Option 4 — cPanel / Traditional Web Hosting

1. Log into your hosting control panel.
2. Open **File Manager** and navigate to `public_html` (or `www`).
3. Upload all files from `Investmentweb/` maintaining the folder structure.
4. The site is immediately live at your domain.

---

### Option 5 — VPS (Nginx)

```nginx
server {
    listen 80;
    server_name yourdomain.com www.yourdomain.com;
    root /var/www/nexvault;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    # Security headers
    add_header X-Frame-Options "SAMEORIGIN";
    add_header X-Content-Type-Options "nosniff";
    add_header Referrer-Policy "strict-origin-when-cross-origin";
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=()";
}
```

Add SSL with Let's Encrypt: `sudo certbot --nginx -d yourdomain.com`

---

## Before Going Live — Checklist

### Branding (replace placeholders)
- [ ] Replace **NexVault** with the client's chosen name in all `.html` files
- [ ] Replace the `⬡` logo icon with the real logo SVG or image
- [ ] Update colours in `css/variables.css` (`--primary`, `--accent`, etc.) to match brand
- [ ] Replace tagline and copy text in `index.html`

### Backend Integration (when ready)
- [ ] Replace `localStorage`/`sessionStorage` auth in `js/auth.js` with real API calls
- [ ] Replace mock data in `js/app.js` (`DATA` object) with live API responses
- [ ] Replace crypto wallet addresses in `js/app.js` (`renderDeposit`) with real addresses
- [ ] Replace QR code placeholders with actual QR code images or a QR generation library

### Security (before launch)
- [ ] Enable HTTPS — **mandatory** for any financial website
- [ ] Set the Content-Security-Policy headers at the server/CDN level (already set in `<meta>` for dev)
- [ ] Remove the demo login bypass in `js/auth.js` (the `|| email.includes('@')` shortcut)
- [ ] Add CSRF protection on all server-side form handlers
- [ ] Add rate limiting on login/register endpoints
- [ ] Implement proper password hashing (bcrypt) server-side
- [ ] Add input validation server-side (never trust client-side only)

### SEO & Performance
- [ ] Update `<title>` and `<meta name="description">` tags with client's brand
- [ ] Add a real `favicon.ico`
- [ ] Add Open Graph / Twitter Card meta tags for social sharing
- [ ] Compress images (if any added later) with tools like Squoosh

---

## Pages Reference

| URL / Hash | Page |
|---|---|
| `index.html` | Marketing landing page |
| `login.html` | Sign in |
| `register.html` | Create account |
| `dashboard.html#dashboard` | Main dashboard overview |
| `dashboard.html#investments` | Holdings table |
| `dashboard.html#portfolio` | Portfolio analytics & charts |
| `dashboard.html#markets` | Live market prices |
| `dashboard.html#assets` | Asset management |
| `dashboard.html#deposit` | Fund account (crypto) |
| `dashboard.html#wallet` | Balance & transaction history |
| `dashboard.html#plans` | Subscription plan management |
| `dashboard.html#news` | News & market insights |
| `dashboard.html#support` | Help & support tickets |
| `dashboard.html#settings` | Account settings |

---

## Making Changes Later

| What to change | Where |
|---|---|
| Colours / fonts | `css/variables.css` |
| Landing page content | `index.html` |
| Add a new dashboard page | Add a `renderXxx(el)` function in `js/app.js`, add to `PAGES` object and `NAV_ITEMS` array |
| Crypto deposit addresses | `js/app.js` → `renderDeposit()` → `cryptos` array |
| Mock portfolio data | `js/app.js` → `DATA` object |
| Plan pricing & features | `js/app.js` → `renderPlans()` and `index.html` plans section |
| Chart styles | `js/charts.js` → `NV_COLORS` |
