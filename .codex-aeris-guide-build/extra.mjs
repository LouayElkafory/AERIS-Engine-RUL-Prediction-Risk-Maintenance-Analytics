import path from 'node:path';
import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true, executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe' });
const page = await browser.newPage({ viewport: {width:1600,height:1000}, deviceScaleFactor:1 });
await page.goto('http://127.0.0.1:5173/engines/ENG-001', {waitUntil:'domcontentloaded'});
await page.getByRole('heading',{name:'Engine Details & RUL Analysis'}).waitFor();
await page.waitForTimeout(700);
await page.evaluate(()=>window.scrollTo(0,760));
await page.waitForTimeout(300);
await page.screenshot({path:path.join(process.cwd(),'screenshots','engine-trends-desktop.png'),animations:'disabled'});
await browser.close();

