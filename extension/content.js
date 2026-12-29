// Reads each element's real colours, maps them with a fixed formula, and overrides them
// through a few shared rules. Work runs before paint, so light colours are never shown.
(() => {
  const start = () => {
  // After an update or removal of the extension, the copy in an open page keeps running but Chrome refuses its calls.
  // It must leave without a trace: a newer copy may be taking over this page.
  const orphaned = () => !chrome.runtime?.id;
  let retired = false;
  const retire = () => {
    if (retired) return; // the marks on the page may belong to the newer copy by now
    retired = true; on = false;
    observer.disconnect(); near.disconnect(); clearInterval(poll);
    for (const r of roots) {
      r.adoptedStyleSheets = r.adoptedStyleSheets.filter((s) => s !== sheet);
      for (const a of MARKS) for (const el of r.querySelectorAll(`[${a}]`)) el.removeAttribute(a);
    }
  };
  const MARKS = ['data-dk', 'data-dk-b', 'data-dk-a', 'data-dk-wait', 'data-dk-dim', 'data-dk-invert', 'data-dk-edit'];
  document.dispatchEvent(new Event('nachmil-retire')); // an older copy leaves before this one reads any colour
  document.addEventListener('nachmil-retire', () => retire(), { once: true });

  // For problem reports: how long our own work took, and what failed.
  const stats = { runs: 0, ms: 0, longest: 0, errors: [] };
  const measured = (job) => (...args) => {
    if (orphaned()) { retire(); return; }
    const from = performance.now();
    try { job(...args); } catch (e) {
      if (stats.errors.length < 3) stats.errors.push(String(e.stack).split('\n').slice(0, 3).join(' ').slice(0, 300));
      throw e;
    } finally {
      const ms = performance.now() - from;
      stats.runs++; stats.ms += ms; stats.longest = Math.max(stats.longest, ms);
    }
  };
  const root = document.documentElement;
  if (!root || !(document instanceof HTMLDocument) || location.hostname === 'challenges.cloudflare.com') return;

  // ---------- colour maths (OKLab) ----------
  const toLin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const toSrgb = (v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
  const lab = ([r, g, b]) => {
    r = toLin(r); g = toLin(g); b = toLin(b);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const rgb = (L, A, B) => {
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
    const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
    const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    return [toSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      toSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      toSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
  };
  const lum = (c) => 0.2126 * toLin(c[0]) + 0.7152 * toLin(c[1]) + 0.0722 * toLin(c[2]);
  const contrast = (a, b) => { a = lum(a); b = lum(b); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };

  const cx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const memo = (f) => { const m = new Map(); return (k) => { let v = m.get(k); if (v === undefined) m.set(k, v = f(k)); return v; }; };
  const parse = memo((s) => {
    const m = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(s);
    if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = s; cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  });
  const mapBg = memo((s) => {
    const c = parse(s); const [L, A, B] = lab(c);
    const C = Math.hypot(A, B);
    return L > 0.5 ? [...rgb(Math.min(L, 0.58, 0.21 + (1 - L) * 0.6 + Math.max(0, C - 0.04) * 1.8), A * 0.85, B * 0.85), c[3]] : c;
  });
  const mapFg = memo((s) => {
    const c = parse(s); const [L, A, B] = lab(c);
    return L < 0.7 ? [...rgb(0.93 - L * 0.35, A, B), c[3]] : c;
  });
  const mapBorder = memo((s) => {
    const c = parse(s); const [L, A, B] = lab(c);
    return L > 0.5 ? [...rgb(0.32 + (1 - L) * 0.3, A * 0.7, B * 0.7), c[3]] : L < 0.3 ? [...rgb(0.5, A, B), c[3]] : c;
  });
  const css = (c) => `rgb(${c[0]} ${c[1]} ${c[2]} / ${c[3]})`;
  const computed = (c) => (c[3] >= 1 ? `rgb(${c[0]}, ${c[1]}, ${c[2]})` : `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${c[3]})`);
  const over = (c, under) => (c[3] >= 1 ? c : [0, 1, 2].map((i) => c[i] * c[3] + under[i] * (1 - c[3])).concat(1));
  const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

  // ---------- shared rules ----------
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`@media screen {
    :root { color-scheme: dark !important; }
    ${window === top ? ':root:not([data-dk]) { background-color: rgb(24 26 27) !important; }' : ''}
    :host { color-scheme: dark; }
    [data-dk-wait] { opacity: 0 !important; }
    [data-dk-dim] { filter: brightness(0.22) !important; }
    [data-dk-invert] { filter: invert(1) hue-rotate(180deg) !important; }
    [data-dk-edit] * { color: inherit !important; background-color: transparent !important; }
  }`);
  const rules = sheet.cssRules[0];
  const BASE = rules.cssRules.length;
  const COLOUR = /color|^fill$|^stroke$|^background-image$/;
  const stopColourFades = () => {
    for (const a of document.getAnimations()) if (a instanceof CSSTransition && COLOUR.test(a.transitionProperty)) a.cancel();
  };
  const UP = ':not(#\\9):not(#\\9)'; // raises specificity above the site's own !important rules
  const ruleIds = new Map();
  const ruleFor = (attr, pseudo, decl) => {
    const key = attr + decl;
    let id = ruleIds.get(key);
    if (id === undefined) {
      ruleIds.set(key, id = String(ruleIds.size));
      rules.insertRule(`[${attr}="${id}"]${UP}${pseudo}{${decl}}`, rules.cssRules.length);
    }
    return id;
  };

  // ---------- one element ----------
  const WHITE = [255, 255, 255, 1];
  const veiled = new WeakSet(); // elements whose background picture carries dark text, so it must be light
  const info = new WeakMap(); // element -> { before, after: backgrounds behind its content, onImage }
  const SIDES = ['Top', 'Right', 'Bottom', 'Left'];
  const gradientColour = /(?:rgba?|oklab|oklch|lab|lch|color|hsla?)\([^()]*\)/g;

  const darkCanvas = mapBg('rgb(255, 255, 255)');
  let rootInfo = { before: WHITE, after: darkCanvas, onImage: false };
  const isDark = (c) => lab(c)[0] < 0.45;
  const parentInfo = (el) => {
    const p = el.parentElement ?? el.getRootNode().host;
    return (p && info.get(p)) || rootInfo;
  };

  function declarations(s, up, svg, isRoot, el) {
    const out = [];
    const bgRaw = parse(s.backgroundColor);
    const image = s.backgroundImage;
    const masked = s.maskImage !== 'none';
    let { before, after, onImage } = up;
    const own = (c) => (c === up.fgOut || c === up.fgSeen ? up.fgRaw : c);
    // Already dark here, by the site's own design: leave it, except for big white panels.
    const behindDark = isDark(before);
    const bigWhite = () => { const [L, A, B] = lab(bgRaw); return L > 0.85 && Math.hypot(A, B) < 0.04 && el && el.offsetWidth > 250 && el.offsetHeight > 100; };
    if (bgRaw[3] > 0) {
      const to = behindDark && !(bgRaw[3] > 0.9 && !masked && bigWhite()) ? bgRaw : masked ? mapFg(s.backgroundColor) : mapBg(s.backgroundColor);
      if (!same(to, bgRaw)) out.push(`background-color:${css(to)}!important`);
      if (!masked) {
        before = over(bgRaw, before); after = over(to, after);
        if (bgRaw[3] > 0.9) onImage = false;
      }
    } else if (isRoot && !behindDark && window === top) out.push(`background-color:${css(darkCanvas)}!important`);
    if (image !== 'none' && !masked) {
      if (el && veiled.has(el)) {
        const veil = 'rgb(24 26 27 / 0.86)';
        out.push(`background-image:linear-gradient(${veil},${veil}),${image}!important`);
        before = WHITE; after = darkCanvas; onImage = false;
      } else if (image.includes('url(')) { if (el && el.offsetWidth > 300 && el.offsetHeight > 60) onImage = el; }
      else if (image.includes('gradient(') && !isDark(before)) {
        const to = image.replace(gradientColour, (c) => css(s.backgroundClip === 'text' ? mapFg(c) : mapBg(c)));
        if (to !== image) out.push(`background-image:${to}!important`);
      }
    }
    const fg = own(s.color);
    const fgRaw = parse(fg);
    let fgOut = fgRaw;
    const darkText = lab(fgRaw)[0] < 0.5;
    // Nothing behind this element changed and it is dark: the site chose this text colour for it.
    const keep = same(before, after);
    if (!onImage) {
      let to = keep ? fgRaw : mapFg(fg);
      if (contrast(to, after) < 4.5 && contrast(fgRaw, before) >= 4.5) {
        const [, A, B] = lab(to);
        const light = [...rgb(0.97, A * 0.3, B * 0.3), to[3]];
        const dark = [...rgb(0.15, A * 0.3, B * 0.3), to[3]];
        to = contrast(light, after) >= contrast(dark, after) ? light : dark;
      }
      if (!same(to, fgRaw) || fg !== s.color) out.push(`color:${css(to)}!important`);
      fgOut = to;
    } else out.push(`color:${fg}!important`);
    if (!keep && s.textShadow !== 'none') out.push(`text-shadow:${s.textShadow.replace(gradientColour, (c) => css(mapBg(c)))}!important`);
    if (svg) {
      for (const p of ['fill', 'stroke']) {
        if (s[p] === 'none' || s[p].startsWith('url')) continue;
        const raw = parse(own(s[p])); const to = keep ? raw : mapFg(own(s[p]));
        if (raw[3] > 0 && !same(to, parse(s[p]))) out.push(`${p}:${css(to)}!important`);
      }
    } else if (!keep && s.borderWidth !== '0px') {
      const cols = SIDES.map((d) => own(s[`border${d}Color`]));
      const to = cols.map(mapBorder);
      if (to.some((c, i) => !same(c, parse(cols[i])))) out.push(`border-color:${to.map(css).join(' ')}!important`);
    }
    return { decl: out.join(';'), here: { before, after, onImage, darkText, opaque: bgRaw[3] > 0.9, fgRaw: fg, fgSeen: s.color, fgOut: same(fgOut, fgRaw) ? null : computed(fgOut) } };
  }

  // ---------- pictures and videos lying behind text ----------
  const MEDIA = new Set(['IMG', 'VIDEO', 'PICTURE']);
  const media = new Map(); // picture -> how often it was checked while visible
  let backdropTimer = 0;
  const hasText = (el) => { for (const c of el.childNodes) if (c.nodeType === 3 && c.data.trim()) return true; return false; };
  const texts = new Set();
  // Is this text really drawn on this picture, with nothing solid in between?
  const liesOn = (t, box, m) => {
    const stack = document.elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    const from = stack.lastIndexOf(t), to = stack.lastIndexOf(m);
    if (from < 0 || to < from) return false;
    for (let i = from; i < to; i++) if (stack.lastIndexOf(stack[i]) === i && info.get(stack[i])?.opaque) return false;
    return true;
  };
  const checkBackdrops = measured(() => {
    backdropTimer = 0;
    const visible = [];
    for (const [m, tries] of media) {
      if (!m.isConnected) { media.delete(m); continue; }
      const b = m.getBoundingClientRect();
      if (b.width < 300 || b.height < 100 || b.top > innerHeight || b.bottom < 0) continue; // checked again on scroll
      visible.push([m, tries, b]);
    }
    if (!visible.length) return;
    const boxes = [];
    for (const t of texts) {
      if (!t.isConnected) { texts.delete(t); continue; }
      const b = t.getBoundingClientRect();
      if (b.width > 8 && b.height > 8 && b.bottom > 0 && b.top < innerHeight) boxes.push([t, b]);
    }
    let retry = false;
    for (const [m, tries, b] of visible) {
      let dark = 0, found = 0;
      for (const [t, q] of boxes) {
        if (q.left < b.right && q.right > b.left && q.top < b.bottom && q.bottom > b.top && liesOn(t, q, m)) {
          dark += info.get(t).darkText ? 1 : -1;
          if (++found >= 8) break;
        }
      }
      if (!found && tries < 4) { media.set(m, tries + 1); retry = true; continue; } // text may still be loading
      media.delete(m);
      if (dark > 0) m.setAttribute('data-dk-dim', '');
    }
    if (retry) backdropTimer = setTimeout(checkBackdrops, 1000);
  });
  document.addEventListener('scroll', () => { if (media.size) backdropTimer ||= setTimeout(checkBackdrops, 200); }, { capture: true, passive: true });

  // ---------- dark logos ----------
  const verdicts = new Map();
  // Pictures of the page's own site can be read in place. Others need a second download, which waits
  // until the page has finished loading so it never competes with it.
  const loaded = new Promise((ok) => (document.readyState === 'complete' ? ok() : addEventListener('load', ok, { once: true })));
  const readInPlace = (el) => {
    if (el.tagName !== 'IMG' || !el.complete || !el.naturalWidth) return;
    try {
      const c = new OffscreenCanvas(48, 48).getContext('2d');
      c.drawImage(el, 0, 0, 48, 48);
      return judgePixels(c.getImageData(0, 0, 48, 48).data);
    } catch { /* another site's picture: not readable */ }
  };
  const ask = async (el, url) => readInPlace(el) ?? (await loaded, !orphaned() && chrome.runtime.sendMessage({ type: 'image', url }).catch(() => false));
  const checkImage = (el, url) => {
    if (!/^(https?|data:image)/.test(url) || verdicts.size > 80) return;
    if (!verdicts.has(url)) verdicts.set(url, ask(el, url));
    verdicts.get(url).then((v) => {
      const k = info.get(el);
      if (v === 'dark' && k && !isDark(k.before) && isDark(k.after)) el.setAttribute('data-dk-invert', '');
    });
  };
  const seen = new WeakSet();
  const considerImage = (el, bgUrl) => {
    const url = bgUrl ?? el.currentSrc;
    if (!url || seen.has(el) || !info.has(el)) return;
    const r = el.getBoundingClientRect();
    if (!r.width || r.width > 420 || r.height > 200) return;
    seen.add(el);
    checkImage(el, url);
  };

  // ---------- batches ----------
  const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'HEAD', 'TITLE', 'NOSCRIPT', 'TEMPLATE', 'BR', 'CANVAS', 'IFRAME', 'SOURCE', 'defs', 'clipPath', 'mask']);
  const roots = new Set();
  let waiting = [];
  const hosts = new Set();
  let polls = 0;
  const poll = setInterval(() => {
    if (orphaned()) { retire(); return; }
    for (const h of hosts) if (!h.isConnected) hosts.delete(h); else if (chrome.dom.openOrClosedShadowRoot(h)) { hosts.delete(h); queue(h); }
    if (++polls > 150) clearInterval(poll);
  }, 100);

  // Far-away and hidden parts wait, invisible, until they come close or are shown.
  const near = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { near.unobserve(e.target); e.target.removeAttribute('data-dk-wait'); queue(e.target); }
  }, { rootMargin: '1200px 0px' });
  const far = (el) => {
    if (el === root || el === document.body || !(el instanceof HTMLElement)) return false;
    const b = el.getBoundingClientRect();
    if (!b.height && !b.width && getComputedStyle(el).display === 'none') return true;
    return b.height > 0 && (b.top > innerHeight + 1200 || b.bottom < -1200);
  };
  const collect = (node, list) => {
    if (!(node instanceof Element) || SKIP.has(node.tagName) || node.hasAttribute('data-dk-wait')) return;
    if (far(node)) { waiting.push(node); return; }
    list.add(node);
    const shadow = node instanceof HTMLElement && chrome.dom.openOrClosedShadowRoot(node);
    if (!shadow && node.localName.includes('-')) hosts.add(node);
    if (node.isContentEditable) return;
    if (shadow) { watch(shadow); for (const c of shadow.children) collect(c, list); }
    for (let c = node.firstElementChild; c; c = c.nextElementSibling) collect(c, list);
  };

  function process(targets) {
    if (ruleIds.size > 3000) {
      ruleIds.clear();
      while (rules.cssRules.length > BASE) rules.deleteRule(rules.cssRules.length - 1);
      targets = new Set([root]);
    }
    const list = new Set();
    // Parents must come before children, so drop targets that sit inside another target.
    for (const n of targets) {
      let p = n.parentNode ?? n.host;
      while (p && !targets.has(p)) p = p.parentNode ?? p.host;
      if (!p && n.isConnected && !n.parentElement?.isContentEditable && !n.parentElement?.closest('[data-dk-wait]')) collect(n, list);
    }
    for (const el of waiting) { el.setAttribute('data-dk-wait', ''); near.observe(el); }
    waiting = [];
    if (!list.size) return;
    let reread = false;
    for (const el of list) if (info.has(el)) { reread = true; break; }
    // Switching the sheet off restyles the whole page, so do that only for big re-reads.
    const whole = list.has(root) || (reread && list.size > 400);
    if (whole) sheet.disabled = true;
    else if (reread) for (const el of list) for (const a of ['data-dk', 'data-dk-b', 'data-dk-a']) if (el.hasAttribute(a)) el.removeAttribute(a);
    if (reread) stopColourFades();
    if (list.has(root)) {
      const dark = getComputedStyle(root).colorScheme.includes('dark') && matchMedia('(prefers-color-scheme: dark)').matches;
      rootInfo = dark ? { before: [18, 18, 18, 1], after: [18, 18, 18, 1], onImage: false } : { before: WHITE, after: darkCanvas, onImage: false };
    }
    const writes = [];
    const votes = new Map();
    const images = [];
    for (const el of list) {
      const s = getComputedStyle(el);
      if (s.display === 'none') { writes.push([el, '', '', '']); continue; }
      const svg = el instanceof SVGElement;
      const { decl, here } = declarations(s, parentInfo(el), svg, el === root, el);
      info.set(el, here);
      if (here.onImage && !svg && !veiled.has(here.onImage) && hasText(el) && s.visibility === 'visible' && s.clipPath === 'none' && parseFloat(s.textIndent) > -200) {
        const b = el.getBoundingClientRect();
        if (b.width > 8 && b.height > 8) votes.set(here.onImage, (votes.get(here.onImage) ?? 0) + (here.darkText ? 1 : -1));
      }
      if (!svg && hasText(el)) texts.add(el);
      if (MEDIA.has(el.tagName)) { if (!media.has(el) && !el.hasAttribute('data-dk-dim')) media.set(el, 0); }
      if (el.isContentEditable) el.toggleAttribute('data-dk-edit', !same(here.before, here.after));
      let b = '', a = '';
      if (!svg && el !== root) {
        const sb = getComputedStyle(el, '::before');
        if (sb.content !== 'none') b = declarations(sb, here, false, false).decl;
        const sa = getComputedStyle(el, '::after');
        if (sa.content !== 'none') a = declarations(sa, here, false, false).decl;
        if (el.tagName === 'IMG') images.push([el]);
        else if (s.backgroundImage.startsWith('url("') && !el.firstElementChild && !el.textContent.trim()) images.push([el, /url\("([^"]+)"\)/.exec(s.backgroundImage)[1]]);
      }
      writes.push([el, decl, b, a]);
    }
    let changed = reread;
    const write = (el, attr, pseudo, decl) => {
      const id = decl || (el === root && attr === 'data-dk') ? ruleFor(attr, pseudo, decl) : null;
      if (el.getAttribute(attr) === id) return;
      changed = true;
      if (id === null) el.removeAttribute(attr); else el.setAttribute(attr, id);
    };
    for (const [el, d, b, a] of writes) {
      write(el, 'data-dk', '', d); write(el, 'data-dk-b', '::before', b); write(el, 'data-dk-a', '::after', a);
    }
    if (whole) sheet.disabled = false;
    if (changed) stopColourFades();
    for (const [el, url] of images) considerImage(el, url);
    for (const [el, v] of votes) if (v > 0) { veiled.add(el); queue(el); }
    if (media.size) backdropTimer ||= setTimeout(checkBackdrops, 300);
  }

  let pending = new Set();
  let frame = 0;
  let on = true;
  const flush = measured(() => {
    frame = 0;
    if (!on) return;
    const todo = pending; pending = new Set();
    for (const r of roots) if (!r.adoptedStyleSheets.includes(sheet)) r.adoptedStyleSheets.push(sheet);
    process(todo);
  });
  const queue = (node) => { if (!on) return; pending.add(node); frame ||= requestAnimationFrame(flush); };
  const busy = new WeakMap();
  const queueCalm = (node) => {
    const now = performance.now();
    let b = busy.get(node);
    if (!b || now - b.since > 1000) busy.set(node, b = { since: now, n: 0, later: b?.later });
    if (++b.n <= 8) queue(node);
    else b.later ||= setTimeout(() => { busy.delete(node); queue(node); }, 700);
  };
  // Sites flip classes on <html>/<body> many times while starting up; one re-read covers them all.
  let wide = 0;
  const queueWide = () => { wide ||= setTimeout(() => { wide = 0; queue(root); }, 200); };

  // Only the colour-related part of an inline style matters to us.
  const colourPart = (text) => (text ?? '').split(';').filter((d) => /color|background|fill|stroke|--/.test(d)).join(';');
  const observer = new MutationObserver(measured((records) => {
    for (const r of records) {
      if (r.type === 'childList') { for (const n of r.addedNodes) if (n instanceof Element) { if (n.tagName === 'STYLE' && n.textContent && info.has(document.body)) queueWide(); else queue(n); } }
      else if (r.attributeName === 'style' ? colourPart(r.oldValue) !== colourPart(r.target.getAttribute('style')) : r.oldValue !== r.target.getAttribute(r.attributeName)) (r.target === root || r.target === document.body ? queueWide() : queueCalm(r.target));
    }
  }));
  function watch(r) {
    if (roots.has(r)) return;
    roots.add(r);
    r.adoptedStyleSheets.push(sheet);
    observer.observe(r, { childList: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['class', 'style', 'hidden', 'open', 'data-theme'] });
  }

  document.addEventListener('animationend', (e) => { if (info.has(e.target)) queueCalm(e.target); }, true);
  document.addEventListener('transitionend', (e) => { if (COLOUR.test(e.propertyName) && info.has(e.target)) queueCalm(e.target); }, true);
  const TOUCHY = 'a, button, [role=button], [role=menuitem], [role=tab], summary, input, select, label, li, tr';
  const restyle = (e) => {
    const el = e.target instanceof Element && e.target.closest(TOUCHY);
    if (el && info.has(el) && el.getElementsByTagName('*').length < 80) queue(el);
  };
  for (const t of ['pointerover', 'pointerout', 'focusin', 'focusout']) document.addEventListener(t, restyle, { capture: true, passive: true });

  // The switches in the popup. Off: the page shows its own colours. On: read everything again.
  globalThis.nachmil = (want) => {
    if (want === on) return;
    on = want;
    pending.clear();
    if (on) queue(root); else sheet.disabled = true;
  };

  globalThis.nachmil.stats = stats;
  globalThis.nachmil.about = (el) => {
    const k = info.get(el);
    return k && `site's text ${k.fgRaw}; background behind it ${css(k.before)}, now ${css(k.after)}${k.onImage ? '; on a picture' : ''}`;
  };

  watch(document);
  queue(root);
  // A stylesheet that arrives late can change anything; an image has no size until it loads.
  document.addEventListener('load', (e) => {
    if (e.target.tagName === 'LINK' && e.target.relList.contains('stylesheet')) queue(root);
    else if (e.target.tagName === 'IMG') considerImage(e.target);
  }, true);
  };

  // This file runs again in open tabs when the settings change.
  const set = (on) => { if (globalThis.nachmil) globalThis.nachmil(on); else if (on) start(); };
  if (window === top) { set(true); return; }
  // A frame follows the site it is shown on, which only the settings can tell.
  const topHost = location.ancestorOrigins[location.ancestorOrigins.length - 1].replace(/^.*:\/\/|:\d+$/g, '');
  chrome.storage.local.get({ off: false, sites: [] }).then(({ off, sites }) => {
    set(!off && !covers(sites, topHost) && !covers(sites, location.hostname));
  });
})();
