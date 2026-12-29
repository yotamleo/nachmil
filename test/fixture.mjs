// node fixture.mjs [extension folder]   Fixed checks on a local page. Exit code 1 if any fails.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname;
const ext = path.resolve(here, process.argv[2] ?? '../extension');
const svg = (c) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200"><rect width="600" height="200" fill="${c}"/></svg>`;
const logo = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><circle cx="20" cy="20" r="14" fill="#111"/></svg>';
const light = `<!doctype html><title>t</title><style>
body{margin:0;background:#fff;color:#111;font:16px sans-serif} #btn{background:#ffcc00;color:#000;border:0;padding:10px} #btn:hover{background:#0044cc;color:#fff}
#grad{background:linear-gradient(#111,#333);-webkit-background-clip:text;color:transparent;font-size:40px} #drop{display:none;background:#fff;color:#000;width:200px} #menu:hover #drop{display:block} #hero{width:600px;height:200px;background:url(/light.svg)} #hero2{width:600px;height:200px;background:url(/dark.svg);color:#fff}
#over{position:relative;width:600px;height:200px} #over img{position:absolute;inset:0;z-index:0} #over p{position:relative;z-index:1;color:#111} @keyframes f{from{background:#06c}to{background:#fff}} #flash{animation:f .8s 1 forwards;background:#fff} #slow{transition:width 3s linear;width:0;height:4px;background:#0a0}
</style><body><p id=text>Hello text</p><div id=menu>Menu<div id=drop><b id=item>Item</b></div></div><button id=btn>Button</button><h1 id=grad>Gradient</h1><div id=hero><p id=herot>Dark on light picture</p></div><div id=hero2><p id=hero2t>Light on dark picture</p></div>
<div id=over><img src=/light.svg><p id=overt>Text over an image</p></div><img id=logo src=/logo.svg width=80 height=40><div style="background:#111;padding:9px"><img id=logo2 src=/logo.svg?2 width=80 height=40></div>
<div id=edit contenteditable><span style="color:#000;background:#fff">typed</span></div><late-host></late-host><div id=anim>x</div><div id=slow></div>
<iframe id=frame srcdoc="<p style='color:#000'>see-through</p>"></iframe><div id=flash>flash</div><div style="height:9000px"></div><p id=bottom>Bottom</p><div style="width:700px;height:200px;background:url(/light.svg)" id=low><p id=lowt>Far text on light picture</p></div></body>`;
const dark = `<!doctype html><title>d</title><style>body{margin:0;background:#0b0e14;color:#dde}#bar{height:12px;width:600px;background:#6fcf97}#pill{border:1px solid #f2994a;color:#889;padding:4px}#modal{background:#fff;color:#111;width:500px;height:300px}</style>
<div id=bar></div><span id=pill>Needs you</span><div id=modal><p id=mt>White panel</p></div>`;
const embedPage = () => `<!doctype html><title>e</title><body style="background:#fff"><p>x</p><iframe id=frame src="http://localhost:${server.address().port}/framed"></iframe>`;
const asked = [];
const server = http.createServer((q, a) => {
  asked.push(q.url);
  const u = q.url.split('?')[0];
  const [type, body] = { '/': ['text/html', light], '/dark': ['text/html', dark], '/embed': ['text/html', embedPage()], '/framed': ['text/html', '<!doctype html><body style="background:#fff"><p>framed</p>'], '/light.svg': ['image/svg+xml', svg('#eef')], '/dark.svg': ['image/svg+xml', svg('#123')], '/logo.svg': ['image/svg+xml', logo] }[u] ?? ['text/plain', ''];
  a.writeHead(200, { 'content-type': type }); a.end(body);
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
const base = `http://127.0.0.1:${server.address().port}`;

const profile = fs.mkdtempSync(path.join(here, 'profile-'));
const ctx = await chromium.launchPersistentContext(profile, {
  executablePath: process.env.CHROME ?? '/usr/bin/chromium', headless: true, colorScheme: 'dark', viewport: { width: 1000, height: 900 },
  ignoreDefaultArgs: ['--disable-extensions'], args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
ctx.setDefaultTimeout(8000);
const worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
const registered = (n) => worker.evaluate(async (want) => { while ((await chrome.scripting.getRegisteredContentScripts()).length !== want) await new Promise((ok) => setTimeout(ok, 50)); }, n);
await registered(1);
const page = await ctx.newPage();
const results = [];
const check = (name, ok, got) => { results.push(ok); console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify(got)); };
const css = (sel, prop) => page.evaluate(([q, p]) => getComputedStyle(document.querySelector(q))[p], [sel, prop]);
const Y = (c) => { const m = c.match(/[\d.]+/g).map(Number); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
const has = (sel, attr) => page.evaluate(([q, a]) => document.querySelector(q).hasAttribute(a), [sel, attr]);

await page.goto(base);
await page.waitForTimeout(1500);
let v = [await css('body', 'backgroundColor'), await css('#text', 'color')];
check('white page turns dark, text light', Y(v[0]) < 40 && Y(v[1]) > 180, v);
v = [await css('#btn', 'backgroundColor'), await css('#btn', 'color')];
check('yellow button keeps some colour and is readable', Y(v[0]) > 60 && Math.abs(Y(v[0]) - Y(v[1])) > 80, v);
await page.hover('#btn'); await page.waitForTimeout(200);
v = await css('#btn', 'backgroundColor');
const m = v.match(/\d+/g).map(Number);
check('hover colour works', m[2] > m[0] + 60, v);
await page.hover('#menu'); await page.waitForTimeout(250);
v = [await css('#drop', 'backgroundColor'), await css('#item', 'color'), await css('#drop', 'opacity')];
check('menu that opens on hover is dark', Y(v[0]) < 40 && Y(v[1]) > 150 && v[2] === '1', v);
await page.mouse.move(900, 5); await page.waitForTimeout(200);
v = await css('#grad', 'backgroundImage');
check('gradient text turns light', Y(v.match(/rgb[^)]*\)/)[0]) > 150, v);
v = [await css('#hero', 'backgroundImage'), await css('#herot', 'color')];
check('light background picture is dimmed', v[0].includes('gradient') && Y(v[1]) > 150, v);
v = [await css('#hero2', 'backgroundImage'), await css('#hero2t', 'color')];
check('dark background picture is left alone', !v[0].includes('gradient') && Y(v[1]) > 200, v);
await page.evaluate(() => scrollTo(0, 300)); await page.waitForTimeout(1500);
check('light image behind text is dimmed', await has('#over img', 'data-dk-dim') && Y(await css('#overt', 'color')) > 150, await css('#overt', 'color'));
check('dark logo on white is flipped', await has('#logo', 'data-dk-invert'));
check('own-site logo is not downloaded twice', asked.filter((u) => u === '/logo.svg').length === 1, asked);
check('dark logo on an already dark box is not flipped', !(await has('#logo2', 'data-dk-invert')));
v = await page.evaluate(() => document.querySelector('#edit').innerHTML);
check('editable text gets no markers', !v.includes('data-dk'), v);
check('editable text is readable', Y(await css('#edit span', 'color')) > 150, await css('#edit span', 'color'));
await page.evaluate(() => { document.querySelector('late-host').attachShadow({ mode: 'open' }).innerHTML = '<p style="background:#fff;color:#000">shadow</p>'; });
await page.waitForTimeout(500);
v = await page.evaluate(() => getComputedStyle(document.querySelector('late-host').shadowRoot.querySelector('p')).backgroundColor);
check('late web component turns dark', Y(v) < 40, v);
v = await page.evaluate(() => new Promise((done) => {
  const d = document.createElement('div'); d.style.background = '#fff'; d.textContent = 'new'; document.body.prepend(d);
  requestAnimationFrame(() => requestAnimationFrame(() => done(getComputedStyle(d).backgroundColor)));
}));
check('new content is dark by the next frame', Y(v) < 40, v);
await page.evaluate(() => { const e = document.querySelector('#slow'); e.style.width = '600px'; });
await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('#text').classList.add('x')); await page.waitForTimeout(300);
v = await css('#slow', 'width');
check('page animations keep running', parseFloat(v) > 20 && parseFloat(v) < 500, v);
v = await page.evaluate(() => new Promise((done) => {
  const e = document.querySelector('#anim'); let i = 0; let writes = 0;
  const o = new MutationObserver((r) => { writes += r.length; }); o.observe(e, { attributes: true, attributeFilter: ['data-dk'] });
  const t = () => { e.style.color = `rgb(${i % 90},${(i * 7) % 90},${(i * 13) % 90})`; if (++i < 180) requestAnimationFrame(t); else done(writes); }; t();
}));
check('colour animation is slowed down', v < 120, v);
await page.evaluate(() => scrollTo(0, 1e6)); await page.waitForTimeout(500);
check('content far below turns dark on arrival', Y(await css('#bottom', 'color')) > 150 && !(await has('#bottom', 'data-dk-wait')), await css('#bottom', 'color'));
v = [await css('#low', 'backgroundImage'), await css('#lowt', 'color')];
check('late part with inherited text on a light picture is handled', v[0].includes('gradient') && Y(v[1]) > 150, v);
v = await page.frameLocator('#frame').locator('html').evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e.querySelector('p')).color]);
check('see-through frame stays see-through, its text is light', v[0] === 'rgba(0, 0, 0, 0)' && Y(v[1]) > 150, v);
v = await css('#flash', 'backgroundColor');
check('colour animation ends dark, not frozen halfway', Y(v) < 40, v);
await page.emulateMedia({ media: 'print' });
v = [await css('body', 'backgroundColor'), await css('#text', 'color')];
check('printing stays black on white', Y(v[0]) > 250 && Y(v[1]) < 30, v);
await page.emulateMedia({ media: 'screen' });

await page.goto(`${base}/dark`); await page.waitForTimeout(800);
v = [await css('body', 'backgroundColor'), await css('#bar', 'backgroundColor'), await css('#pill', 'borderTopColor'), await css('#pill', 'color')];
check('already dark page keeps its exact colours', v.join() === 'rgb(11, 14, 20),rgb(111, 207, 151),rgb(242, 153, 74),rgb(136, 136, 153)', v);
v = [await css('#modal', 'backgroundColor'), await css('#mt', 'color')];
check('big white panel on a dark page turns dark', Y(v[0]) < 40 && Y(v[1]) > 150, v);

// The switch for everywhere.
const click = async (n) => { await worker.evaluate((off) => chrome.storage.local.set({ off }), n === 0); await registered(n); await page.waitForTimeout(700); };
const badge = () => worker.evaluate(() => chrome.action.getBadgeText({}));
const look = async () => [await css('body', 'backgroundColor'), await css('#text', 'color'), await page.frameLocator('#frame').locator('p').evaluate((e) => getComputedStyle(e).color)];
const isLight = (x) => Y(x[0]) > 250 && Y(x[1]) < 30 && Y(x[2]) < 30;
const isDarkNow = (x) => Y(x[0]) < 40 && Y(x[1]) > 180 && Y(x[2]) > 150;
await page.goto(base); await page.waitForTimeout(800);
await click(0); v = [...await look(), await badge()];
check('off everywhere: open page returns to its own colours', isLight(v) && v[3] === 'off', v);
await page.evaluate(() => { const d = document.createElement('p'); d.id = 'later'; d.style.cssText = 'background:#fff;color:#000'; d.textContent = 'x'; document.body.prepend(d); });
await page.waitForTimeout(300);
check('off everywhere: new content is left alone', !(await has('#later', 'data-dk')));
await click(1); v = [...await look(), await css('#later', 'backgroundColor'), await badge()];
check('on again: same page turns dark again, new content too', isDarkNow(v) && Y(v[3]) < 40 && v[4] === '', v);
await click(0); await page.reload(); await page.waitForTimeout(500);
v = await page.evaluate(() => document.querySelectorAll('[data-dk]').length);
check('off everywhere: a new page is not touched at all', v === 0 && isLight(await look()), v);
await click(1); v = await look();
check('on again: a page opened while off turns dark', isDarkNow(v), v);

// The popup: the switch for one site, and the report. It is opened as a page and told which tab it belongs to.
await page.goto(`${base}/embed?secret=1`); await page.waitForTimeout(800);
const other = await ctx.newPage(); await other.goto(base.replace('127.0.0.1', 'localhost')); await other.waitForTimeout(800);
const tabOf = (p) => worker.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u), p.url());
const pop = await ctx.newPage(); await pop.setViewportSize({ width: 280, height: 540 });
await pop.addInitScript((t) => {
  chrome.tabs.query = async () => [t]; window.close = () => {};
  chrome.tabs.create = async ({ url }) => { globalThis.opened = url; }; // never reach GitHub from a test
  navigator.clipboard.write = async (items) => { globalThis.copied = (await items[0].getType('image/png')).size; };
}, await tabOf(page));
await pop.goto(`chrome-extension://${new URL(worker.url()).host}/popup.html`);
await pop.waitForFunction(() => document.querySelector('#host').textContent);
const shot = (name) => process.env.SHOT && pop.screenshot({ path: `${process.env.SHOT}-${name}.png` });
const bg = (p) => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
const frameBg = () => page.frameLocator('#frame').locator('body').evaluate((e) => getComputedStyle(e).backgroundColor);
const marks = () => Promise.all(page.frames().map((f) => f.evaluate(() => document.querySelectorAll('[data-dk]').length)));
const tabBadge = async (p) => worker.evaluate((tabId) => chrome.action.getBadgeText({ tabId }), (await tabOf(p)).id);

v = [await bg(page), await frameBg()];
check('page and its frame from another site start dark', v.every((c) => Y(c) < 40), v);
v = [await pop.textContent('#host'), await pop.isChecked('#here'), await pop.isChecked('#all')];
check('popup shows the site and that it is on', v.join() === '127.0.0.1,true,true', v);
await shot('on');
await pop.click('#here'); await page.waitForTimeout(700);
await shot('off');
v = [await bg(page), await frameBg(), await bg(other), await tabBadge(page), await tabBadge(other)];
check('site off: page and frame return to light, another site stays dark', Y(v[0]) > 250 && Y(v[1]) > 250 && Y(v[2]) < 40 && v[3] === 'off' && v[4] === '', v);
await page.reload(); await page.waitForTimeout(800);
v = [...await marks(), await tabBadge(page)];
check('site off: after a reload neither page nor frame is touched', v.join() === '0,0,off', v);
await page.goto(base); await page.waitForTimeout(800);
v = [...await marks(), await tabBadge(page)];
check('site off: covers its other pages and inline frames', v.join() === '0,0,off', v);
await page.goto(`${base}/embed?secret=1`); await page.waitForTimeout(500);
await pop.click('#here'); await page.waitForTimeout(700);
v = [await bg(page), await frameBg(), await tabBadge(page)];
check('site on again: page and frame turn dark', Y(v[0]) < 40 && Y(v[1]) < 40 && v[2] === '', v);
await worker.evaluate(() => chrome.storage.local.set({ sites: ['localhost'] })); await page.waitForTimeout(700);
v = [await bg(page), await frameBg(), await bg(other)];
check('a site that is off is also left alone inside other pages', Y(v[0]) < 40 && Y(v[1]) > 250 && Y(v[2]) > 250, v);
v = await worker.evaluate(() => [covers(['a.com'], 'a.com'), covers(['a.com'], 'x.a.com'), covers(['a.com'], 'ba.com'), covers(['x.a.com'], 'a.com')]);
check('a site covers its subdomains only', v.join() === 'true,true,false,false', v);

// All other sites off, this one on.
await worker.evaluate(() => chrome.storage.local.set({ sites: [] })); await pop.reload(); await pop.waitForFunction(() => document.querySelector('#host').textContent);
await pop.click('#all'); await page.waitForTimeout(700);
await shot('only');
v = [await pop.isChecked('#here'), await pop.isChecked('#all'), await bg(page), await frameBg(), await bg(other), await tabBadge(page), await tabBadge(other)];
check('others off: this site stays dark, the other turns light', v[0] && !v[1] && Y(v[2]) < 40 && Y(v[3]) < 40 && Y(v[4]) > 250 && v[5] === 'on' && v[6] === 'off', v);
await page.bringToFront(); await page.reload(); await page.waitForTimeout(800);
v = [await bg(page), await frameBg(), await tabBadge(page)];
check('others off: after a reload this site and its frame from elsewhere are dark', Y(v[0]) < 40 && Y(v[1]) < 40 && v[2] === 'on', v);
await other.bringToFront(); await other.reload(); await other.waitForTimeout(800);
v = [await other.evaluate(() => document.querySelectorAll('[data-dk]').length), await tabBadge(other)];
check('others off: a new page elsewhere is not touched at all', v.join() === '0,off', v);
await pop.click('#here'); await registered(0); await page.waitForTimeout(700);
v = [await bg(page), await frameBg(), await tabBadge(page)];
check('others off: this site can be turned off too', Y(v[0]) > 250 && Y(v[1]) > 250 && v[2] === 'off', v);
await pop.click('#here'); await registered(1); await pop.click('#all'); await page.waitForTimeout(700);
await other.bringToFront(); await other.waitForTimeout(500); v = [await bg(other)];
await page.bringToFront(); await page.waitForTimeout(500); v.push(await bg(page), await tabBadge(page), JSON.stringify(await worker.evaluate(() => settings())));
check('others on again: both are dark, nothing is left over', Y(v[0]) < 40 && Y(v[1]) < 40 && v[2] === '' && JSON.parse(v[3]).sites.length === 0, v);

await pop.click('summary'); await pop.selectOption('#kind', 'Page is slow'); await pop.fill('#note', 'after scrolling & more');
await page.evaluate(() => { document.body.onclick = () => { globalThis.reached = true; }; });
await pop.click('#pick'); await page.waitForTimeout(300);
await page.click('p'); await page.waitForTimeout(700);
v = await worker.evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ['POPUP'] })).length);
check('the real popup opens again after pointing', v === 1, v);
v = await page.evaluate(() => [globalThis.reached ?? 'no', document.body.innerText.includes('Esc') || document.documentElement.innerText.includes('Esc cancels')]);
check('pointing at a part does not click the page, and cleans up', v.join() === 'no,false', v);
await page.click('p');
check('after pointing, clicks reach the page again', await page.evaluate(() => globalThis.reached === true));
await pop.reload(); await pop.waitForFunction(() => document.querySelector('#picked').textContent);
v = [await pop.inputValue('#kind'), await pop.inputValue('#note'), await pop.textContent('#picked')];
check('popup keeps the note and shows the chosen part', v.join('|') === 'Page is slow|after scrolling & more|Chosen: html > body > p', v);
// Break our own script for a moment, to see its error arrive in the report.
const inPage = (func) => worker.evaluate(([tabId, f]) => chrome.scripting.executeScript({ target: { tabId }, func: f === 'break' ? () => { globalThis.getComputedStyle = () => { throw new Error('test failure'); }; } : () => { delete globalThis.getComputedStyle; } }), [tabId, func]);
const tabId = (await tabOf(page)).id;
await inPage('break');
await page.evaluate(() => document.body.append(document.createElement('div')));
// The tab lies behind the popup page here, so its next frame can take a second.
await worker.evaluate((id) => chrome.scripting.executeScript({ target: { tabId: id }, func: async () => { for (let i = 0; i < 100 && !globalThis.nachmil.stats.errors.length; i++) await new Promise((ok) => setTimeout(ok, 50)); } }), tabId);
await inPage('mend');
await shot('report');
await pop.click('form button:not([type])');
const opened = new URL(await (await pop.waitForFunction(() => globalThis.opened)).jsonValue());
check('report goes to our repository', opened.origin + opened.pathname === 'https://github.com/yotamleo/nachmil/issues/new', opened.href);
const q = opened.searchParams;
v = [q.get('title'), q.get('body')];
check('report is filled in, without the private part of the address', v[0] === '127.0.0.1: Page is slow' && v[1].includes(`${base}/embed\n`) && !v[1].includes('secret') && v[1].includes('after scrolling & more') && /: loaded, [1-9]\d* of \d+ elements/.test(v[1]), v);
v = [await pop.evaluate(() => globalThis.copied), v[1]];
check('report names the broken part, our time and our errors', /body > p\nsize \d+x\d+, text rgb.*\nmarks: data-dk.*site's text rgb\(0, 0, 0\); background behind it rgb\(255 255 255/.test(v[1]) && /Our work: \d+ ms in [1-9]/.test(v[1]) && v[1].includes('Our errors: Error: test failure'), v[1]);
check('screenshot is copied', v[0] > 100 && v[1].includes('Ctrl+V'), v);

// Updating the extension while pages are open: the old copy must leave and the new one take over.
await worker.evaluate(() => chrome.storage.local.set({ sites: [] }));
await page.bringToFront(); await page.goto(base); await page.waitForTimeout(1200);
const sheets = () => page.evaluate(() => document.adoptedStyleSheets.length);
v = [await sheets(), await has('#bottom', 'data-dk-wait')];
check('before the update: one copy at work, far parts waiting', v.join() === '1,true', v);
const log = await ctx.newCDPSession(page); await log.send('Runtime.enable');
const errors = []; log.on('Runtime.exceptionThrown', (e) => errors.push(e.exceptionDetails.exception?.description ?? e.exceptionDetails.text));
// Reload it with the same call as the arrow on its card.
const admin = await ctx.newPage(); await admin.goto('chrome://extensions');
v = await admin.evaluate(async (id) => {
  await chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true });
  await chrome.developerPrivate.reload(id, { failQuietly: true });
  const state = async () => (await chrome.developerPrivate.getExtensionInfo(id)).state;
  for (let i = 0; i < 60 && await state() !== 'ENABLED'; i++) await new Promise((ok) => setTimeout(ok, 50));
  return state();
}, new URL(worker.url()).host);
check('extension starts again', v === 'ENABLED', v);
await admin.close(); await page.bringToFront(); await page.waitForTimeout(1500);
await page.evaluate(() => { const d = document.createElement('p'); d.id = 'after'; d.style.cssText = 'background:#fff;color:#000'; d.textContent = 'x'; document.body.prepend(d); });
await page.waitForTimeout(500);
v = [await sheets(), await css('body', 'backgroundColor'), await css('#text', 'color'), await css('#after', 'backgroundColor')];
check('after the update: one copy, page and new content dark', v[0] === 1 && Y(v[1]) < 40 && Y(v[2]) > 180 && Y(v[3]) < 40, v);
await page.evaluate(() => scrollTo(0, 1e6)); await page.waitForTimeout(700);
v = [await css('#bottom', 'opacity'), await css('#bottom', 'color')];
check('after the update: parts that were waiting still appear', v[0] === '1' && Y(v[1]) > 150, v);
check('after the update: no errors from the old copy', errors.length === 0, [errors.length, errors[0]]);

await ctx.close(); server.close(); fs.rmSync(profile, { recursive: true, force: true });
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
