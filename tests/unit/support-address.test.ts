import { describe, expect, it } from 'vitest';
import { DEFAULT_REPLY_TO } from '@/lib/delivery-email';
import { REPLY_TO } from '@/lib/nurture';
import catalog from '@/data/products/product_catalog.json';
import registry from '@/data/domains/domain_registry.json';
import ownership from '@/data/seo/route_ownership.json';

// A customer's reply, and every "write to us" line, goes to info@ on the main site
// (weddingplannerfree.com since 28 Nov 2026, PR #287). Its Email Routing forward is the
// same as the old info@weddingchecklistpdf.com one, which stays for shipped app builds.
describe('support address follows the main site', () => {
  const expected = `info@${ownership.parent_host}`;
  it('reply-to on order and marketing mail is info@ on the main host', () => {
    expect(DEFAULT_REPLY_TO).toBe(expected);
    expect(REPLY_TO).toBe(expected);
  });
  it('the catalog and domain registry name the same support address', () => {
    expect(catalog.support_email).toBe(expected);
    expect((registry as { support_email: string }).support_email).toBe(expected);
  });
});
