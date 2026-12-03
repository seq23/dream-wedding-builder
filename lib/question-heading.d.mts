// Types for lib/question-heading.mjs (plain ESM so the engine-page normalizer and the
// app templates share it; tsconfig has allowJs: false).
export const IMPERATIVE: Set<string>;
export const BLOCK_QUESTIONS: Readonly<Record<string, string>>;
export const AUTHORED_QUESTIONS: Readonly<Record<string, string>>;
export function questionHeading(heading: string): string;
export function isQuestion(heading: string): boolean;
export function questionH2s(html: string): string;
export function authorByline(html: string, name: string): string;
