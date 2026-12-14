// Takes a homepage screenshot of every site in sites.json and saves it to images/<name>.jpg
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';

const sites = JSON.parse(readFileSync('sites.json', 'utf8'));
mkdirSync('images', { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  locale: 'en-AU',
  timezoneId: 'Australia/Sydney',
  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
});

// Buttons that close cookie banners and "switch country" pop-ups
const dismissText = /^(accept all|accept|allow all|i agree|agree|got it|ok|stay on this site|no thanks|close|dismiss|×|✕)$/i;

async function openPage(page, url) {
  const attempts = [
    { waitUntil: 'networkidle', timeout: 45000 },
    { waitUntil: 'load', timeout: 60000 },
    { waitUntil: 'domcontentloaded', timeout: 90000 },
  ];
  for (const opts of attempts) {
    try {
      await page.goto(url, opts);
      return;
    } catch (err) {
      console.log(`  retrying ${url} (${err.message.split('\n')[0]})`);
    }
  }
  throw new Error('page did not load');
}

async function clearPopups(page) {
  for (let round = 0; round < 2; round++) {
    const buttons = page.locator('button, a[role="button"], [role="button"], a');
    const count = Math.min(await buttons.count(), 400);
    for (let i = 0; i < count; i++) {
      const b = buttons.nth(i);
      try {
        const text = ((await b.innerText({ timeout: 200 })) || '').trim();
        if (dismissText.test(text) && (await b.isVisible())) {
          await b.click({ timeout: 1500 });
          await page.waitForTimeout(600);
        }
      } catch { /* ignore */ }
    }
  }
  // Hide anything still floating on top: dialogs, cookie bars, chat widgets
  await page.addStyleTag({
    content: `
      [role="dialog"], [aria-modal="true"], .modal, .popup,
      [id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i],
      [class*="newsletter" i][class*="popup" i], iframe[title*="chat" i],
      #shopify-pc__banner, .shopify-localization-popup { display: none !important; }
      body { overflow: auto !important; }
    `,
  }).catch(() => {});
  // Remove leftover full-screen dark overlays (the backdrop behind a closed pop-up)
  await page.evaluate(() => {
    const vw = window.innerWidth, vh = window.innerHeight;
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
      const r = el.getBoundingClientRect();
      const coversScreen = r.width >= vw * 0.9 && r.height >= vh * 0.9;
      const tinted = cs.backgroundColor.startsWith('rgba') && !cs.backgroundColor.endsWith(', 0)');
      if (coversScreen && tinted && Number(cs.zIndex) > 0) el.style.display = 'none';
    }
  }).catch(() => {});
}

for (const site of sites) {
  const page = await context.newPage();
  try {
    await openPage(page, site.url);
    await page.waitForTimeout(4000); // let sliders, fonts and pop-ups appear
    await clearPopups(page);
    if (new URL(page.url()).pathname !== new URL(site.url).pathname) {
      // a click took us to another page: go back to the homepage and just hide pop-ups
      await openPage(page, site.url);
      await page.waitForTimeout(3000);
      await page.addStyleTag({ content: '[role="dialog"],[aria-modal="true"],[id*="cookie" i],[class*="cookie" i]{display:none!important}' }).catch(() => {});
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `images/${site.name}.jpg`, type: 'jpeg', quality: 72 });
    console.log(`saved ${site.name}`);
  } catch (err) {
    console.log(`failed ${site.name}: ${err.message}`);
  } finally {
    await page.close();
  }
}
await browser.close();
