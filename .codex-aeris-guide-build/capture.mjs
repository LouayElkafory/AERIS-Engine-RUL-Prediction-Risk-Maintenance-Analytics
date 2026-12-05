import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const base = 'http://127.0.0.1:5173';
const out = path.join(process.cwd(), 'screenshots');
const browser = await chromium.launch({
  headless: true,
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const pageErrors = [];
const requestFailures = [];
page.on('pageerror', (error) => pageErrors.push(error.message));
page.on('console', (message) => { if (message.type() === 'error') pageErrors.push(message.text()); });
page.on('requestfailed', (request) => {
  if (request.url().startsWith(base) || request.url().includes('localhost:8000')) requestFailures.push(`${request.method()} ${request.url()} ${request.failure()?.errorText}`);
});

async function snap(name, fullPage = false) {
  await page.screenshot({ path: path.join(out, name), fullPage, animations: 'disabled' });
}
async function loaded() {
  await page.waitForTimeout(450);
}

await page.goto(`${base}/fleet`, { waitUntil: 'domcontentloaded' });
await page.locator('.engine-table tbody tr').first().waitFor({ timeout: 15000 });
await loaded();
await snap('fleet-desktop.png');
const fleetOverflow = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));

const search = page.getByPlaceholder('Search by Engine ID');
await search.fill('ENG-001');
await page.getByRole('link', { name: 'ENG-001' }).waitFor({ timeout: 8000 });
const searchRows = await page.locator('.engine-table tbody tr').count();
await page.locator('.engine-id-link').first().click();
await page.getByRole('heading', { name: 'Engine Details & RUL Analysis' }).waitFor();
await loaded();
await snap('engine-planning-desktop.png');
const planning = await page.locator('.engine-metrics').innerText();
const chartCount = await page.locator('.recharts-wrapper').count();

await page.getByRole('button', { name: 'Evaluation mode' }).click();
await page.getByText('Official RUL', { exact: true }).waitFor();
await loaded();
await snap('engine-evaluation-desktop.png');
const evaluation = await page.locator('.engine-metrics').innerText();

await page.goto(`${base}/costs`, { waitUntil: 'domcontentloaded' });
await page.getByRole('heading', { name: 'Maintenance Cost Comparison' }).waitFor();
await page.getByRole('button', { name: 'Apply scenario' }).click();
await page.getByText(/Scenario Output/).first().waitFor({ timeout: 10000 });
await loaded();
await snap('cost-scenario-desktop.png');
const strategyCards = await page.locator('.strategy-card').count();
const scenarioValues = await page.locator('.strategy-card').allInnerTexts();

await page.goto(`${base}/model`, { waitUntil: 'domcontentloaded' });
await page.getByRole('heading', { name: 'Model Performance & Data Context' }).waitFor();
await page.getByText('10.52', { exact: true }).waitFor({ timeout: 10000 });
await loaded();
await snap('model-performance-desktop.png');
const modelMetrics = await page.locator('[aria-label="Model evaluation metrics"]').innerText();
const modelOverflow = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));

await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${base}/fleet`, { waitUntil: 'domcontentloaded' });
await page.locator('.engine-table tbody tr').first().waitFor({ timeout: 15000 });
await loaded();
await snap('fleet-mobile.png');
const mobileLayout = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, menuVisible: getComputedStyle(document.querySelector('.mobile-menu-button')).display !== 'none' }));
await page.getByRole('button', { name: 'Open navigation' }).click();
await page.locator('.sidebar--mobile-open').waitFor();
await loaded();
await snap('fleet-mobile-menu.png');
await page.getByRole('link', { name: 'Engine Details' }).click();
await page.getByRole('heading', { name: 'Open engine analysis' }).waitFor();
const menuClosedAfterNavigation = await page.locator('.sidebar--mobile-open').count() === 0;

await page.goto(`${base}/fleet`, { waitUntil: 'domcontentloaded' });
await page.locator('.engine-table tbody tr').first().waitFor({ timeout: 15000 });
await page.locator('input[type="number"]').nth(0).fill('30');
await page.locator('input[type="number"]').nth(1).fill('15');
await page.getByRole('button', { name: 'Apply planning rule' }).click();
const planningValidation = await page.getByRole('alert').innerText();

await fs.writeFile(path.join(out, 'browser-results.json'), JSON.stringify({
  fleetOverflow, modelOverflow, mobileLayout, searchRows, chartCount, strategyCards,
  scenarioValues, planning, evaluation, modelMetrics, menuClosedAfterNavigation,
  planningValidation, pageErrors, requestFailures,
}, null, 2));
await browser.close();
