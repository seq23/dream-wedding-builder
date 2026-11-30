import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEGAL_CONTACT, LEGAL_ENTITY_FIRST_MENTION } from '../../lib/legal-entity';
import { organizationNode } from '../../lib/site-home';

// Owner ruling 29 Nov 2026: the legal operator is Redwood Reserve Holdings LLC; Spry Labs is its trade name.
describe('legal pages name the legal company', () => {
  it('uses the exact wording', () => {
    expect(LEGAL_ENTITY_FIRST_MENTION).toBe('Spry Labs, the trade name of Redwood Reserve Holdings LLC, a Wyoming limited liability company');
    expect(LEGAL_CONTACT).toBe('Spry Labs (Redwood Reserve Holdings LLC), 30 N. Gould St, Ste R, Sheridan, WY 82801, USA');
  });
  for (const page of ['terms', 'privacy', 'disclaimer', 'about']) {
    it(`/${page} renders the entity and the contact line`, () => {
      const src = readFileSync(`app/${page}/page.tsx`, 'utf8');
      expect(src).toMatch(/\{LEGAL_ENTITY_FIRST_MENTION\}/);
      expect(src).toMatch(/\{LEGAL_CONTACT\}/);
    });
  }
  it('the JSON-LD parent organization carries the legal name', () => {
    const parent = organizationNode().parentOrganization as Record<string, unknown>;
    expect(parent.legalName).toBe('Redwood Reserve Holdings LLC');
  });
});
