import './globals.css';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { AppShell } from '@/components/AppShell';
import { SiteHostProvider } from '@/components/SiteLink';
import { apexHost, CANONICAL_HOSTS, isCanonicalHost, PARENT_HOST } from '@/lib/site-config';
import { PartnerLinkCarry } from '@/components/PartnerLinkCarry';
import { siteDirectory } from '@/lib/site-directory';
import { beaconPayload, CF_BEACON_SRC, webAnalyticsToken } from '@/lib/web-analytics';
import { ogImages, ogImageUrl, pageFrameNodes, resolveSiteHost, siteHome } from '@/lib/site-home';
import { breadcrumbTrail, pageNameFor } from '@/lib/page-frame';
import { JsonLd } from '@/components/seo/JsonLd';
import { PATHNAME_HEADER } from '@/lib/pathname-header';

// Dream Wedding type (design system, 6 Nov 2026): Instrument Serif (headings),
// Instrument Sans (body, buttons), DM Mono (tabs, prices), from Google Fonts with
// display=swap so text shows at once in the fallback face.
const FONTS_HREF = 'https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Instrument+Sans:wght@400;600;700&family=Instrument+Serif:ital@0;1&display=swap';

// Host-aware so each of the four sites links its own icon, manifest and share card
// (served per host by app/favicon.ico, app/og.png, ... route handlers). Pages that set
// their own openGraph replace this block wholesale, which is why seoMetadata() and
// app/page.tsx carry images too; tests/unit/seo-hygiene-og.test.ts checks both paths.
export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = resolveSiteHost(requestHeaders.get('x-forwarded-host') ?? requestHeaders.get('host'));
  const origin = `https://${host}`;
  return {
  metadataBase: new URL('https://weddingplannerfree.com'),
  title: { default: siteHome(host).name, template: `%s | ${siteHome(host).name}` },
  description: 'Free wedding planning guides and paid execution tools for checklists, budgets, timelines, guest lists, and seating charts.',
  robots: { index: true, follow: true },
  // Impact (Zola affiliate programme) site-ownership check, owner-approved 9 Oct 2026.
  other: { 'impact-site-verification': '625d5e62-9ea8-4408-8f13-c7ab8b89c814' },
  icons: {
    icon: [{ url: `${origin}/favicon.ico`, sizes: '48x48' }, { url: `${origin}/icon-192.png`, type: 'image/png', sizes: '192x192' }],
    apple: [{ url: `${origin}/apple-touch-icon.png`, sizes: '180x180' }]
  },
  manifest: `${origin}/site.webmanifest`,
  openGraph: { siteName: siteHome(host).name, type: 'website', images: ogImages(host, siteHome(host).name) },
  twitter: { card: 'summary_large_image', images: [ogImageUrl(host)] }
  };
}
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers();
  const rawHost = apexHost(requestHeaders.get('x-forwarded-host') ?? requestHeaders.get('host'));
  const siteHost = isCanonicalHost(rawHost) ? rawHost : PARENT_HOST;
  // Only real canonical hosts report: previews and localhost would pollute production numbers.
  const beaconToken = requestHeaders.get(PATHNAME_HEADER) === '/two-phones' ? null : isCanonicalHost(rawHost) ? webAnalyticsToken(rawHost) : null;
  // The structured-data frame for whatever page this is: the one Organization, this
  // page's WebPage and its breadcrumb trail (lib/page-frame.ts). It lives here
  // because a frame each template has to remember is a frame the next page will be
  // missing - sixteen indexable pages built from plain JSX had no structured data at
  // all. Pages that emit their own richer WebPage or BreadcrumbList use the same
  // @id, so the nodes merge rather than contradict. Skipped on the noindex surfaces
  // (admin, checkout, dashboard, the download pack), which no engine reads.
  const pathname = requestHeaders.get(PATHNAME_HEADER) ?? '/';
  const indexable = !['/admin', '/api', '/order', '/dashboard', '/pack', '/two-phones'].some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const pageName = pageNameFor(pathname) ?? siteHome(siteHost).name;
  const frame = indexable ? pageFrameNodes({
    host: siteHost, path: pathname, name: pageName,
    description: siteHome(siteHost).definition,
    breadcrumbs: breadcrumbTrail(siteHost, pathname, pageName)
  }) : null;
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href={FONTS_HREF} />
      </head>
      <body>
        {/* Cloudflare Web Analytics. Rendered here because the zone's auto-install never
            reached this Worker's HTML; the token is per host (data/cf_web_analytics.json).
            The payload names the same-origin endpoint: with a bare token the beacon posts
            cross-origin and the browser blocks it (lib/web-analytics.ts). */}
        {beaconToken ? <script defer src={CF_BEACON_SRC} data-cf-beacon={JSON.stringify(beaconPayload(beaconToken))} /> : null}
        {/* The directory is resolved here, on the server, and handed to AppShell
            as plain strings. AppShell is a client component and importing
            hub_pages.json there would ship every hub's full body text to the
            browser to produce a dozen link labels. */}
        {/* First in the body on purpose: an engine reads the first Organization it
            finds, and this is the one with the logo and the sameAs profiles. */}
        {frame ? <JsonLd data={frame} /> : null}
        {/* Every SiteA / SiteLink below reads the domain it is served on from here. */}
        <SiteHostProvider host={siteHost}>
          <AppShell siteHost={siteHost} directory={siteDirectory(siteHost)}>{children}</AppShell>
          <PartnerLinkCarry hosts={CANONICAL_HOSTS} />
        </SiteHostProvider>
      </body>
    </html>
  );
}
