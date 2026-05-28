import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const req = createRequire(import.meta.url);
let puppeteer;
const candidates = [
  path.join(__dirname, 'node_modules', 'puppeteer'),
  'C:/Users/nateh/AppData/Local/Temp/puppeteer-test/node_modules/puppeteer',
];
for (const c of candidates) { try { puppeteer = req(c); break; } catch {} }
if (!puppeteer) { try { puppeteer = (await import('puppeteer')).default; } catch {} }
if (!puppeteer) { console.error('Puppeteer not found'); process.exit(1); }

const url = process.argv[2] || 'http://localhost:3000';
const label = process.argv[3] || 'full';

const dir = path.join(__dirname, 'temporary screenshots');
fs.mkdirSync(dir, { recursive: true });

let n = 1;
while (fs.existsSync(path.join(dir, `screenshot-full-${n}-${label}.png`))) n++;
const out = path.join(dir, `screenshot-full-${n}-${label}.png`);

const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });
await new Promise(r => setTimeout(r, 900));
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log('Saved:', out);
