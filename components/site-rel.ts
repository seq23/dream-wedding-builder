// Owner ruling 24 Dec 2026: a link from one of the owner's domains to another of
// them says rel="nofollow", so search engines do not count one as vouching for the
// other. Links within the same domain stay followed. One Builder serves all four
// wedding domains, so the answer depends on the domain the page is served on.

// The domains this deployment serves. tests/unit/site-rel.test.tsx holds this equal
// to data/seo/route_ownership.json without shipping that file to the browser.
export const OWN_HOSTS = [
  'weddingplannerfree.com',
  'weddingbudgetspreadsheet.com',
  'weddingtimelinetemplate.com',
  'weddingseatingchartmaker.com'
];

/** The rel a link to `href` carries on a page served on `siteHost`. */
export function siteRel(href: string, siteHost: string, rel?: string): string | undefined {
  let target: string;
  try {
    target = new URL(href).hostname.replace(/^www\./, '');
  } catch {
    return rel; // a relative path stays on this domain
  }
  if (target === siteHost || !OWN_HOSTS.includes(target)) return rel;
  const words = new Set((rel ?? '').split(/\s+/).filter(Boolean));
  words.add('nofollow');
  return [...words].join(' ');
}
