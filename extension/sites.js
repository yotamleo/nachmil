// Is this host on the list of sites to leave alone? A listed site covers its subdomains too.
function covers(sites, host) {
  return sites.some((s) => host === s || host.endsWith(`.${s}`));
}
