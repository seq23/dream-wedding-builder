// The $39 suite holds the Day-of Handoff and Cue Pack PDF, and the $12 budget workbook's catalog claim names its
// Bar and drinks and Tips tabs (18 Dec 2026, handoff prompts A and J). The real workbook is private, so
// `npm run validate:downloads -- --require-files` proves the claim against the file; this pins what is committed.
import { describe, expect, it } from 'vitest';
import downloads from '@/product-builds/manifests/download_manifest.json';
import releases from '@/product-builds/r2/release_manifest.json';
import catalog from '@/data/products/product_catalog.json';
import preview from '@/data/products/product_preview_manifest.json';

const dl = (id: string) => (downloads as any).products.find((p: any) => p.product_id === id);
const HANDOFF = 'DWB-HANDOFF-001_v1.0.0.pdf';

describe('operations suite contents', () => {
  it('lists the handoff PDF with the same checksum as the stand-alone pack, in the manifest and the packaged zip', () => {
    const inSuite = dl('operations-suite').files.find((f: any) => f.path === HANDOFF);
    const alone = dl('day-of-handoff-pack').files.find((f: any) => f.path === HANDOFF);
    expect(inSuite?.sha256).toBeTruthy();
    expect(inSuite.sha256).toBe(alone.sha256);
    const rel = (releases as any).releases.find((r: any) => r.product_id === 'operations-suite');
    expect(rel.files).toContain(HANDOFF);
    expect(rel.file_count).toBe(rel.files.length);
  });

  it('names the Day-of Handoff and Cue Pack in its catalog feature list', () => {
    const suite = (catalog as any).products.find((p: any) => p.id === 'operations-suite');
    expect(suite.features.some((f: string) => f.includes('Day-of Handoff and Cue Pack'))).toBe(true);
  });
});

describe('budget workbook catalog claim', () => {
  it('names the Bar and drinks and Tips tabs, with the same claim in the preview manifest', () => {
    const cat = (catalog as any).products.find((p: any) => p.id === 'budget-spreadsheet').inventory;
    const previewSheets = ((preview as any).products as any[]).filter((p) => p.name === 'Wedding Budget Spreadsheet').map((p) => p.inventory.sheets);
    expect(previewSheets).toHaveLength(1);
    for (const sheets of [cat.sheets, previewSheets[0]]) {
      expect(sheets.some((s: string) => s.startsWith('Bar and drinks'))).toBe(true);
      expect(sheets.some((s: string) => s.startsWith('Tips'))).toBe(true);
    }
    expect(cat.formula_count).toBeGreaterThan(40);
  });
});
