// Takes a homepage screenshot of every site in sites.json and saves it to images/<name>.jpg
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';

const sites = JSON.parse(readFileSync('sites.json', 'utf8'));
mkdirSync('images', { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
});

for (const site of sites) {
  const page = await context.newPage();
  try {
    await page.goto(site.url, { waitUntil: 'networkidle', timeout: 45000 })
      .catch(() => page.goto(site.url, { waitUntil: 'load', timeout: 45000 }));
    await page.waitForTimeout(3000); // let sliders and fonts settle
    await page.screenshot({ path: `images/${site.name}.jpg`, type: 'jpeg', quality: 72 });
    console.log(`saved ${site.name}`);
  } catch (err) {
    console.log(`failed ${site.name}: ${err.message}`);
  } finally {
    await page.close();
  }
}
await browser.close();
