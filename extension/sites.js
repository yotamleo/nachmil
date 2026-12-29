// Is this host on the list of sites to leave alone? A listed site covers its subdomains too.
function covers(sites, host) {
  return sites.some((s) => host === s || host.endsWith(`.${s}`));
}

// off: all sites are off, except those in `only`. Otherwise all are on, except those in `sites`.
function settings() {
  return chrome.storage.local.get({ off: false, sites: [], only: [] });
}
// A frame follows the page it is shown on; a site that was switched off is also left alone inside other pages.
function isOn({ off, sites, only }, pageHost, host = pageHost) {
  return off ? covers(only, pageHost) : !covers(sites, pageHost) && !covers(sites, host);
}
