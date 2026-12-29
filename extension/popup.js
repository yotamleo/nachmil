const $ = (id) => document.getElementById(id);
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const url = /^https?:/.test(tab.url ?? '') ? new URL(tab.url) : null;
const host = url?.hostname ?? '';
const usable = /^[\w.-]+$/.test(host); // Chrome's own pages have no host; an IPv6 address may not be a valid site pattern
let now = await settings();

const onHere = () => usable && isOn(now, host);
function show() {
  $('host').textContent = host || 'This page';
  $('here').checked = onHere();
  $('here').disabled = !usable;
  $('all').checked = !now.off;
  $('state').textContent = !usable ? 'Cannot be changed here' : onHere() ? 'On for this site' : 'Off for this site';
}
show();
$('report').hidden = !url;

// Each switch changes only what its label says, so this site keeps its state when the others change.
$('here').onchange = $('all').onchange = async () => {
  const off = !$('all').checked;
  if (usable) {
    const list = off ? 'only' : 'sites'; // the sites that differ from the rest
    const others = now[list].filter((s) => !covers([s], host));
    now[list] = $('here').checked === off ? [...others, host] : others;
  }
  now.off = off;
  show();
  await chrome.storage.local.set(now);
  $('reload').hidden = !usable;
};
$('reload').onclick = async () => { await chrome.tabs.reload(tab.id); window.close(); };

// ---------- report ----------
// Pointing at the page closes this window, so what was filled in is kept until the report is opened.
const { draft } = await chrome.storage.session.get('draft');
const picked = draft?.url === tab.url && draft?.tabId === tab.id ? draft.picked : undefined;
if (draft?.url === tab.url && draft?.tabId === tab.id) {
  $('report').open = true;
  $('kind').value = draft.kind; $('note').value = draft.note; $('shot').checked = draft.shot;
  $('picked').textContent = picked ? `Chosen: ${picked.split('\n')[0]}` : '';
}
$('pick').onclick = async () => {
  await chrome.storage.session.set({ draft: { tabId: tab.id, url: tab.url, kind: $('kind').value, note: $('note').value, shot: $('shot').checked, picked } });
  await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, injectImmediately: true, files: ['picker.js'] });
  window.close();
};

// A frozen page never answers, so do not wait for it long.
const askPage = () => Promise.race([
  chrome.scripting.executeScript({
    target: { tabId: tab.id }, injectImmediately: true,
    func: () => {
      const s = globalThis.nachmil?.stats;
      return [
        `${s ? 'loaded' : 'not loaded'}, ${document.querySelectorAll('[data-dk]').length} of ${document.querySelectorAll('*').length} elements changed, window ${innerWidth}x${innerHeight}`,
        ...(s ? [`Our work: ${Math.round(s.ms)} ms in ${s.runs} runs, longest ${Math.round(s.longest)} ms, page open for ${Math.round(performance.now() / 1000)} s`, `Our errors: ${s.errors.join(' | ') || 'none'}`] : []),
      ].join('\n');
    },
  }).then(([r]) => r.result),
  new Promise((ok) => setTimeout(ok, 1000, 'the page did not answer')),
]).catch((e) => `the page cannot be read (${e.message})`);

async function copyScreenshot() {
  try {
    const png = await (await fetch(await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }))).blob();
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    return true;
  } catch { return false; } // a crashed page has no picture; the report still helps
}

document.querySelector('form').onsubmit = async (e) => {
  e.preventDefault();
  const kind = $('kind').value;
  const copied = $('shot').checked && await copyScreenshot();
  const body = [
    `**Page:** ${url.origin}${url.pathname}`, // without the part after "?", which can hold private keys
    `**Problem:** ${kind}`,
    '', $('note').value.trim(), '',
    ...(copied ? ['**Screenshot:** click here and press Ctrl+V (Cmd+V on a Mac)', ''] : []),
    ...(picked ? ['**Broken part:**', '```', picked, '```'] : []),
    `Version ${chrome.runtime.getManifest().version}, ${onHere() ? 'on' : 'off'} for this site, ${now.off ? 'off' : 'on'} for others`,
    `In the page: ${await askPage()}`,
    navigator.userAgent,
  ].join('\n');
  await chrome.storage.session.remove('draft');
  const q = new URLSearchParams({ title: `${host}: ${kind}`, body });
  await chrome.tabs.create({ url: `https://github.com/yotamleo/nachmil/issues/new?${q}` });
};
