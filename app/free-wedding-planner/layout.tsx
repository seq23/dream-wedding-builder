// /free-wedding-planner is a client component, and a client component cannot
// export metadata. Next resolves metadata from the nearest server layout, so the
// canonical for this route lives here.
import { seoMetadata } from '@/lib/seo';
import { PARENT_HOST } from '@/lib/site-config';
import { PLANNER_ROUTE } from '@/lib/planner-seed';
export const metadata = seoMetadata({
  title: 'Free wedding planner, no account',
  description: 'Plan your wedding free in your browser, with no account and no email. See your dated plan first, then choose what to keep.',
  host: PARENT_HOST,
  path: PLANNER_ROUTE
});
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
