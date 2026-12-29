importScripts('sites.js');

// ---------- on/off, everywhere or for one site ----------
// Where it is off, the page scripts are not registered at all, so nothing runs in newly opened pages.
const PAGE = {
  id: 'page', matches: ['<all_urls>'],
  js: ['sites.js', 'judge.js', 'content.js'], runAt: 'document_start', allFrames: true, matchOriginAsFallback: true,
};
const settings = () => chrome.storage.local.get({ off: false, sites: [] });
const hostOf = (tab) => (tab.url ? new URL(tab.url).hostname : '');

async function apply() {
  const { off, sites } = await settings();
  const there = (await chrome.scripting.getRegisteredContentScripts()).length > 0;
  const page = { ...PAGE, excludeMatches: ['*://challenges.cloudflare.com/*', ...sites.map((s) => `*://*.${s}/*`)] };
  if (off && there) await chrome.scripting.unregisterContentScripts();
  if (!off) await chrome.scripting[there ? 'updateContentScripts' : 'registerContentScripts']([page]);
  await chrome.action.setBadgeText({ text: off ? 'off' : '' });
}

const badge = (tab, sites) => chrome.action.setBadgeText({ tabId: tab.id, text: covers(sites, hostOf(tab)) ? 'off' : null }).catch(() => {});

// Open tabs follow at once. Chrome's own pages refuse scripts, which is fine.
async function applyToOpenTabs() {
  const { off, sites } = await settings();
  for (const tab of await chrome.tabs.query({ discarded: false })) {
    badge(tab, sites);
    const target = { tabId: tab.id, allFrames: true };
    chrome.scripting.executeScript(off || covers(sites, hostOf(tab))
      ? { target, injectImmediately: true, func: () => globalThis.nachmil?.(false) }
      : { target, injectImmediately: true, files: PAGE.js }).catch(() => {});
  }
}

let last = Promise.resolve(); // one at a time, so quick changes cannot overlap
const inTurn = (job) => { last = last.then(job).catch(console.error); };
chrome.runtime.onInstalled.addListener(() => { inTurn(apply); inTurn(applyToOpenTabs); });
chrome.runtime.onStartup.addListener(() => inTurn(apply));
chrome.storage.local.onChanged.addListener(() => { inTurn(apply); inTurn(applyToOpenTabs); }); // the popup writes the settings
// Chrome clears a tab's own badge when it opens another page.
chrome.tabs.onUpdated.addListener(async (_id, change, tab) => { if (change.status) badge(tab, (await settings()).sites); });

// ---------- pointing at the broken part, for a report ----------
chrome.runtime.onMessage.addListener(async (msg, { tab }) => {
  if (msg.type !== 'picked') return;
  chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: () => globalThis.nachmilStopPicking?.() }).catch(() => {});
  const { draft } = await chrome.storage.session.get('draft');
  await chrome.storage.session.set({ draft: { ...draft, picked: msg.picked ?? draft?.picked } });
  chrome.action.openPopup({ windowId: tab.windowId }).catch(() => {}); // if Chrome refuses, the draft waits for the next click on the button
});

// ---------- logo checks ----------
let ready;
const offscreen = () => (ready ??= chrome.offscreen.createDocument({
  url: 'offscreen.html', reasons: ['BLOBS'], justification: 'Check whether a logo is dark on transparent',
}).catch(() => {}));

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg.type !== 'image') return;
  offscreen().then(() => chrome.runtime.sendMessage({ type: 'analyse', url: msg.url })).then(reply, () => reply(false));
  return true;
});
