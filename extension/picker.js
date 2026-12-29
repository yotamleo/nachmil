// "Point at the broken part": the next click names an element for the report instead of reaching the page.
// It reports names, sizes and colours, never the text of the page.
(() => {
  if (globalThis.nachmilStopPicking) return;
  const box = document.createElement('div');
  box.style.cssText = 'all:initial;position:fixed;z-index:2147483647;pointer-events:none;outline:3px solid #ff4fa3;outline-offset:-1px';
  const hint = document.createElement('div');
  hint.style.cssText = 'all:initial;position:fixed;z-index:2147483647;pointer-events:none;top:12px;left:50%;transform:translateX(-50%);padding:8px 14px;border-radius:8px;background:#181a1b;color:#fff;font:14px system-ui,sans-serif';
  hint.textContent = 'Click the part that looks wrong. Esc cancels.';

  const name = (el) => el.localName + (el.id ? `#${el.id}` : '') + [...el.classList].slice(0, 3).map((c) => `.${c}`).join('');
  const describe = (el) => {
    const path = [];
    for (let e = el; e && path.length < 4; e = e.parentElement ?? e.getRootNode().host) path.unshift(name(e));
    const s = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    const image = s.backgroundImage.includes('url(') ? 'picture' : s.backgroundImage === 'none' ? 'none' : 'gradient';
    const marks = el.getAttributeNames().filter((a) => a.startsWith('data-dk')).join(' ');
    return [
      `${path.join(' > ').slice(0, 300)}${window === top ? '' : ' (in a frame)'}`,
      `size ${Math.round(b.width)}x${Math.round(b.height)}, text ${s.color}, background ${s.backgroundColor}, background image ${image}`,
      `marks: ${marks || 'none'}; ${globalThis.nachmil?.about(el) ?? 'not handled by the extension'}`,
    ].join('\n');
  };

  const move = (e) => {
    const b = e.composedPath()[0].getBoundingClientRect?.();
    if (b) Object.assign(box.style, { top: `${b.top}px`, left: `${b.left}px`, width: `${b.width}px`, height: `${b.height}px` });
  };
  const finish = (picked) => { globalThis.nachmilStopPicking(); chrome.runtime.sendMessage({ type: 'picked', picked }); };
  const swallow = (e) => {
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type === 'click') finish(e.composedPath()[0] instanceof Element ? describe(e.composedPath()[0]) : null);
  };
  const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); finish(null); } };
  const PRESS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click'];
  globalThis.nachmilStopPicking = () => {
    for (const t of PRESS) removeEventListener(t, swallow, true);
    removeEventListener('pointermove', move, true); removeEventListener('keydown', key, true);
    box.remove(); hint.remove();
    delete globalThis.nachmilStopPicking;
  };
  for (const t of PRESS) addEventListener(t, swallow, true);
  addEventListener('pointermove', move, true); addEventListener('keydown', key, true);
  document.documentElement.append(box);
  if (window === top) document.documentElement.append(hint);
})();
