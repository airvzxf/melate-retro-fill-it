// End-to-end run of the userscript against the real miloteria.mx page, in a
// fresh browser without login: "Comprar" leads to the login page, so nothing
// is ever bought. Usage (from e2e/): npm install && npm test
// CHROMIUM_PATH picks the browser (default /usr/bin/chromium); screenshots and
// the console log go to e2e/out/.
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'melate-retro-fill.user.js'), 'utf8');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const URL = 'https://miloteria.mx/melate-retro';
let failures = 0;
const check = (ok, what) => { console.log(ok ? 'PASS' : 'FAIL', what); if (!ok) failures++; };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  // Like Tampermonkey @run-at document-idle: run once the DOM is parsed
  await ctx.addInitScript(`if (location.hostname === 'miloteria.mx') document.addEventListener('DOMContentLoaded', () => {\n${SCRIPT}\n});`);
  const page = await ctx.newPage();
  const logs = [];
  page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e}`));
  const dialogs = [];
  page.on('dialog', async (d) => { dialogs.push(d.message()); await d.dismiss(); });

  const shot = (name) => page.screenshot({ path: path.join(OUT, name + '.png') });
  const table = () => page.evaluate(() => [...document.querySelectorAll('.table-container table tr')]
    .map((r) => r.querySelectorAll('td')[1]?.textContent.trim()).filter((t) => /^\d/.test(t || '')));
  const modalOpen = () => page.locator('#melate-fill-error').count().then((n) => n > 0);
  const notice = () => page.evaluate(() => { const n = document.getElementById('melate-fill-existing'); return n && n.style.display !== 'none' ? n.innerText : null; });
  const message = () => page.evaluate(() => { const e = document.getElementById('melate-fill-error'); return e && e.style.display !== 'none' ? e.innerText : null; });
  const clickModal = (text) => page.evaluate((t) => [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === t).pop().click(), text);
  const open = async () => {
    await page.goto(URL);
    await page.waitForSelector('#melate-fill-error', { state: 'attached', timeout: 40000 });
    await page.waitForTimeout(300);
  };
  // Add series by hand, through the page's own buttons
  const addByHand = async (series) => {
    for (const s of series) {
      await page.evaluate((nums) => {
        const btn = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === t);
        btn('Limpiar').click();
        for (const n of nums) document.querySelector(`td.number-container input[value="${n}"]`).closest('label').click();
      }, s);
      await page.waitForTimeout(300);
      await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Agregar').click());
      await page.waitForTimeout(600);
    }
  };
  const fill = async (text, { replace }) => {
    await page.fill('#melate-fill-error ~ * textarea, textarea', text);
    await page.evaluate((r) => { const c = document.querySelector('#melate-fill-existing input[type=checkbox]'); if (c) c.checked = r; }, replace);
    await clickModal('Llenar series');
  };

  // 1. Empty table: the modal opens once the page is ready, without notice
  await open();
  check(logs.some((l) => l.includes('Página lista.')), 'logs "Página lista." before opening the modal');
  check((await table()).length === 0, 'table starts empty');
  check((await notice()) === null, 'no notice with an empty table');
  await shot('01-empty');

  // 2. Escape leaves the table alone; add 3 series by hand
  await page.keyboard.press('Escape');
  check(!(await modalOpen()), 'Escape closes the modal');
  await addByHand([[1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12], [13, 14, 15, 16, 17, 18]]);
  check((await table()).length === 3, 'three series added by hand');

  // 3. Reload: the notice shows the 3 series with "Reemplazarlas" checked
  await open();
  check(/ya tiene 3 series/.test((await notice()) || ''), 'notice shows 3 series');
  check(await page.evaluate(() => document.querySelector('#melate-fill-existing input[type=checkbox]').checked), 'replace checked by default');
  await shot('02-notice');

  // 4. Borrar todo: first click asks, second deletes, even with text
  await page.fill('textarea', '1 2 3 4 5 6');
  await clickModal('Borrar todo');
  check(/^Confirma:/.test((await message()) || ''), 'first click asks to confirm');
  check((await table()).length === 3, 'nothing deleted after the first click');
  await shot('03-confirm');
  await clickModal('Borrar todo');
  await page.waitForFunction(() => /eliminadas?|No se pudieron/.test(document.getElementById('melate-fill-error').innerText), null, { timeout: 30000 });
  check((await table()).length === 0, 'second click deletes every series');
  check((await page.inputValue('textarea')) === '', 'second click clears the text');
  check((await notice()) === null, 'notice hidden after deleting');
  await shot('04-deleted');

  // 5. Append (unchecked): 3 by hand + 2 pasted = 5, then "Comprar" opens /buy
  await page.keyboard.press('Escape');
  await addByHand([[1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12], [13, 14, 15, 16, 17, 18]]);
  await open();
  await fill('13 15 16 24 32 33\n3 14 18 19 34 35', { replace: false });
  await page.waitForURL(/\/(buy|login)/, { timeout: 30000 }).catch(() => {});
  check(/\/(buy|login)/.test(page.url()), `append: "Comprar" leaves the page (${page.url()})`);
  await shot('05-buy-after-append');
  check(logs.some((l) => l.includes('Todas las series se validaron correctamente.')), 'append: 5 series validated');

  // 6. Replace (checked): back to the selection page, 5 series -> 2
  await open();
  check(/ya tiene 5 series/.test((await notice()) || ''), 'notice shows 5 series');
  await fill('20 21 22 23 24 25\n26 27 28 29 30 31', { replace: true });
  await page.waitForURL(/\/(buy|login)/, { timeout: 60000 }).catch(() => {});
  check(/\/(buy|login)/.test(page.url()), `replace: "Comprar" leaves the page (${page.url()})`);
  check(logs.some((l) => l.includes('Se eliminaron de la tabla: 5 series.')), 'replace: the 5 series were deleted');
  await shot('06-buy-after-replace');
  await page.goto(URL);
  await page.waitForSelector('#melate-fill-error', { state: 'attached', timeout: 40000 });
  check(JSON.stringify(await table()) === JSON.stringify(['20-21-22-23-24-25', '26-27-28-29-30-31']), 'replace: the table holds only the 2 new series');

  // 7. Cancel leaves the table alone
  await clickModal('Cancelar');
  check((await table()).length === 2, 'Cancel leaves the table alone');

  // 8. A series that appears while the modal is open updates the notice
  await open();
  check(/ya tiene 2 series/.test((await notice()) || ''), 'notice shows 2 series');
  await addByHand([[33, 34, 35, 36, 37, 38]]);
  check(/ya tiene 3 series/.test((await notice()) || ''), 'notice follows a series added while the modal is open');
  await shot('08-notice-updated');

  fs.writeFileSync(path.join(OUT, 'console.log'), logs.join('\n') + '\n');
  console.log('dialogs:', JSON.stringify(dialogs));
  console.log('page errors:', JSON.stringify(logs.filter((l) => /\[(error|pageerror)\]/.test(l))));
  console.log(failures ? `${failures} FAILED` : 'ALL PASSED');
  await browser.close();
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
