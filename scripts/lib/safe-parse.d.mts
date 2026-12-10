// Types for scripts/lib/safe-parse.mjs (tsconfig has allowJs: false).
export interface ScriptElement { attrs: Record<string, string>; text: string; inert: boolean }
export function decodeEntities(text: unknown): string;
export function hostOf(url: unknown): string;
export function hostIs(url: unknown, domain: unknown): boolean;
export function jsonForScript(value: unknown): string;
export function scriptElements(html: unknown): ScriptElement[];
export function isEnabledScript(script: ScriptElement): boolean;
export function loadsClarity(html: unknown): boolean;
export function visibleText(html: unknown): string;
export function elementTexts(html: unknown, tag: string): string[];
export function jsonLdBlocks(html: unknown): string[];
