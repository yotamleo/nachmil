// node bench.mjs <shard> <shards> [site filter]   Loads each site with: no extension, ours, Dark Reader.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname;
const [shard, shards, filter] = [+process.argv[2], +process.argv[3], process.argv[4]];
const out = path.join(here, process.env.OUT ?? 'bench');
fs.mkdirSync(out, { recursive: true });
const sites = fs.readFileSync(path.join(here, process.env.SITES ?? 'sites/set3.txt'), 'utf8').trim().split('\n')
  .map((url) => ({ url, name: new URL(url).hostname.replace(/^www\./, '') }))
  .filter((r) => !filter || r.name.includes(filter)).filter((_, i) => i % shards === shard);
const exts = { none: null, ours: path.join(here, process.env.EXT ?? '../extension'), darkreader: path.join(here, 'darkreader') };

const contexts = {};
for (const [v, ext] of Object.entries(exts)) {
  const profile = fs.mkdtempSync(path.join(here, 'profile-'));
  const ctx = await chromium.launchPersistentContext(profile, {
    executablePath: '/usr/bin/chromium', headless: true, colorScheme: 'dark', viewport: { width: 1280, height: 900 },
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ext ? [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] : [],
  });
  if (ext) {
    const worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker', { timeout: 10000 });
    await worker.evaluate(() => new Promise((ok) => setTimeout(ok, 1000))); // page scripts are registered on install
  }
  contexts[v] = { ctx, profile };
}
await new Promise((r) => setTimeout(r, 2500)); // let Dark Reader finish its first-run setup

function readText() {
  const items = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const done = new Set();
  while (walker.nextNode() && items.length < 400) {
    const el = walker.currentNode.parentElement;
    if (!el || done.has(el) || walker.currentNode.data.trim().length < 2) continue;
    done.add(el);
    const range = document.createRange(); range.selectNodeContents(walker.currentNode);
    const r = range.getClientRects()[0];
    if (!r || r.width < 8 || r.height < 6 || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) continue;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!hit || !(el.contains(hit) || hit.contains(el))) continue;
    const s = getComputedStyle(el);
    if (s.visibility !== 'visible' || +s.opacity < 0.5) continue;
    const cx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
    cx.fillStyle = s.webkitTextFillColor; cx.fillRect(0, 0, 1, 1);
    const fg = [...cx.getImageData(0, 0, 1, 1).data];
    if (fg[3] < 128) continue;
    items.push({ text: walker.currentNode.data.trim().slice(0, 40), fg, rect: [r.left, r.top, r.right, r.bottom], size: parseFloat(s.fontSize), bold: +s.fontWeight >= 700 });
  }
  return items;
}

for (const site of sites) {
  for (const v of Object.keys(exts)) {
    const res = { site: site.name, variant: v, frames: [] };
    const page = await contexts[v].ctx.newPage();
    try {
      await page.setContent('<html style="background:#111;color-scheme:dark"></html>');
      const cdp = await contexts[v].ctx.newCDPSession(page);
      cdp.on('Page.screencastFrame', (f) => {
        res.frames.push([f.metadata.timestamp * 1000, f.data]);
        cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
      });
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 40, maxWidth: 320, maxHeight: 225 });
      await page.goto(site.url, { waitUntil: 'commit', timeout: 25000 });
      await cdp.send('Performance.enable');
      await page.waitForLoadState('domcontentloaded', { timeout: 20000 });
      await page.waitForTimeout(4500);
      const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
      Object.assign(res, { task: m.TaskDuration, script: m.ScriptDuration, style: m.RecalcStyleDuration, layout: m.LayoutDuration, nodes: m.Nodes });
      res.responseStart = await page.evaluate(() => performance.timing.responseStart);
      res.end = Date.now();
      await cdp.send('Page.stopScreencast');
      res.text = await page.evaluate(readText);
      await page.screenshot({ path: path.join(out, `${site.name}-${v}.png`), timeout: 15000 });
      // Hover up to 6 visible links or buttons: does anything change colour, as the site intended?
      const spots = await page.evaluate(() => [...document.querySelectorAll('a, button')].flatMap((el) => {
        const b = el.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2;
        if (b.width < 20 || b.height < 12 || x < 0 || y < 0 || x > innerWidth || y > innerHeight || !el.contains(document.elementFromPoint(x, y))) return [];
        (window.__spots ??= []).push(el); return [[x, y]];
      }).filter((_, i, a) => i % Math.ceil(a.length / 6) === 0));
      res.hover = [];
      for (const [x, y] of spots) {
        const look = () => page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y)?.closest('a, button'); if (!e) return ''; const c = getComputedStyle(e); return c.color + c.backgroundColor; }, [x, y]);
        await page.mouse.move(2, 2); await page.waitForTimeout(120);
        const a = await look(); await page.mouse.move(x, y); await page.waitForTimeout(350);
        res.hover.push(a !== await look());
      }
      await page.mouse.move(640, 450);
      for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 700); await page.waitForTimeout(60); }
      await page.screenshot({ path: path.join(out, `${site.name}-${v}-scrollfast.png`), timeout: 15000 });
      await page.waitForTimeout(1200);
      res.scrollText = await page.evaluate(readText);
      await page.screenshot({ path: path.join(out, `${site.name}-${v}-scroll.png`), timeout: 15000 });
    } catch (e) {
      res.error = String(e).split('\n')[0].slice(0, 150);
    }
    await page.close();
    fs.writeFileSync(path.join(out, `${site.name}-${v}.json`), JSON.stringify(res));
    console.log(site.name, v, res.error ?? `task=${res.task.toFixed(2)}s text=${res.text.length} frames=${res.frames.length} hover=${res.hover.filter(Boolean).length}/${res.hover.length}`);
  }
}
for (const { ctx, profile } of Object.values(contexts)) { await ctx.close(); fs.rmSync(profile, { recursive: true, force: true }); }
