// Types for scripts/seo/add_question_asks.mjs (tsconfig has allowJs: false).
export interface AskSources {
  copy: { default: string; lines: Record<string, string>; excluded: Record<string, string> };
  listed: string[];
  price: string;
  label: string;
}
export function askSources(root: string): AskSources;
export function askHtml(slug: string, place: 'top' | 'end', sources: AskSources): string;
export function addAsks(html: string, slug: string, sources: AskSources): string;
export function run(root: string): { pages: number; changed: number };
