// node prof.mjs <url> [ext]   Time spent per line group inside our content script.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
const here = import.meta.dirname;
const ext = path.join(here, process.argv[3] ?? '../extension');
const profile = fs.mkdtempSync(path.join(here, 'profile-'));
const ctx = await chromium.launchPersistentContext(profile, {
  executablePath: '/usr/bin/chromium', headless: true, colorScheme: 'dark', viewport: { width: 1280, height: 900 },
  ignoreDefaultArgs: ['--disable-extensions'], args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
await new Promise((ok) => setTimeout(ok, 2000)); // page scripts are registered on install
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start');
await page.goto(process.argv[2], { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});
await page.waitForTimeout(4500);
const { profile: p } = await cdp.send('Profiler.stop');
const byId = new Map(p.nodes.map((n) => [n.id, n]));
const parent = new Map(); for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const lines = new Map(); let total = 0;
p.samples.forEach((id, i) => {
  for (let n = byId.get(id); n; n = byId.get(parent.get(n.id))) {
    if (n.callFrame.url.startsWith('chrome-extension') && n.callFrame.url.endsWith('content.js')) {
      const dt = p.timeDeltas[i] / 1000; total += dt;
      const k = `${n.callFrame.functionName || '(anon)'}:${n.callFrame.lineNumber + 1}${byId.get(id) !== n ? ' > ' + byId.get(id).callFrame.functionName : ''}`;
      lines.set(k, (lines.get(k) ?? 0) + dt); break;
    }
  }
});
console.log(process.argv[2], 'ours total', Math.round(total), 'ms');
for (const [k, v] of [...lines].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(String(Math.round(v)).padStart(6), k);
await ctx.close(); fs.rmSync(profile, { recursive: true, force: true });
