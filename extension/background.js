importScripts('sites.js');

// ---------- on/off, everywhere or for one site ----------
// Where it is off, the page scripts are not registered at all, so nothing runs in newly opened pages.
const PAGE = {
  id: 'page',
  js: ['sites.js', 'judge.js', 'content.js'], runAt: 'document_start', allFrames: true, matchOriginAsFallback: true,
};
const patterns = (sites) => sites.map((s) => `*://*.${s}/*`);
const hostOf = (tab) => (tab.url ? new URL(tab.url).hostname : '');

async function apply() {
  const { off, sites, only } = await settings();
  const none = off && !only.length;
  const there = (await chrome.scripting.getRegisteredContentScripts()).length > 0;
  const page = { ...PAGE, matches: off ? patterns(only) : ['<all_urls>'], excludeMatches: ['*://challenges.cloudflare.com/*', ...(off ? [] : patterns(sites))] };
  if (none && there) await chrome.scripting.unregisterContentScripts();
  if (!none) await chrome.scripting[there ? 'updateContentScripts' : 'registerContentScripts']([page]);
  await chrome.action.setBadgeText({ text: off ? 'off' : '' });
}

// Only a tab that differs from the rest gets its own badge.
const badge = (tab, now) => {
  const on = isOn(now, hostOf(tab));
  chrome.action.setBadgeText({ tabId: tab.id, text: on !== now.off ? null : on ? 'on' : 'off' }).catch(() => {});
};

// Open tabs follow at once. Chrome's own pages refuse scripts, which is fine.
async function applyToOpenTabs() {
  const now = await settings();
  for (const tab of await chrome.tabs.query({ discarded: false })) {
    badge(tab, now);
    const target = { tabId: tab.id, allFrames: true };
    chrome.scripting.executeScript(isOn(now, hostOf(tab))
      ? { target, injectImmediately: true, files: PAGE.js }
      : { target, injectImmediately: true, func: () => globalThis.nachmil?.(false) }).catch(() => {});
  }
}

let last = Promise.resolve(); // one at a time, so quick changes cannot overlap
const inTurn = (job) => { last = last.then(job).catch(console.error); };
chrome.runtime.onInstalled.addListener(() => { inTurn(apply); inTurn(applyToOpenTabs); });
chrome.runtime.onStartup.addListener(() => inTurn(apply));
chrome.storage.local.onChanged.addListener(() => { inTurn(apply); inTurn(applyToOpenTabs); }); // the popup writes the settings
// Chrome clears a tab's own badge when it opens another page.
chrome.tabs.onUpdated.addListener(async (_id, change, tab) => { if (change.status) badge(tab, await settings()); });
// With all other sites off, the scripts are registered for the chosen sites only. Frames from elsewhere on their pages are added here.
chrome.webNavigation.onCommitted.addListener(async ({ tabId, frameId }) => {
  if (!frameId) return;
  const now = await settings();
  if (!now.off || !now.only.length || !isOn(now, hostOf(await chrome.tabs.get(tabId)))) return;
  chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, injectImmediately: true, files: PAGE.js }).catch(() => {});
});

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
