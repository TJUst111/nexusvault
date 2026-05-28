import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const url = process.argv[2] || 'http://localhost:3000';
const label = process.argv[3] || '';

const dir = path.join(__dirname, 'temporary screenshots');
fs.mkdirSync(dir, { recursive: true });

let n = 1;
const base = label ? `screenshot-${n}-${label}.png` : `screenshot-${n}.png`;
while (fs.existsSync(path.join(dir, label ? `screenshot-${n}-${label}.png` : `screenshot-${n}.png`))) n++;
const filename = label ? `screenshot-${n}-${label}.png` : `screenshot-${n}.png`;
const outputPath = path.join(dir, filename);

// Try to load puppeteer from several locations
let puppeteer;
const candidates = [
  path.join(__dirname, 'node_modules', 'puppeteer'),
  'C:/Users/nateh/AppData/Local/Temp/puppeteer-test/node_modules/puppeteer',
  'puppeteer',
];
for (const c of candidates) {
  try {
    const req = createRequire(import.meta.url);
    puppeteer = req(c);
    break;
  } catch {}
}
if (!puppeteer) {
  try { puppeteer = (await import('puppeteer')).default; } catch {}
}
if (!puppeteer) {
  console.error('Puppeteer not found. Run: npm install puppeteer');
  process.exit(1);
}

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
});

const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });
await new Promise(r => setTimeout(r, 800));
await page.screenshot({ path: outputPath });
await browser.close();

console.log(`Screenshot saved: temporary screenshots/${filename}`);
