// Types for scripts/search_intelligence/lib.mjs, so TypeScript tests can import it.
export declare const root: string;
export declare function read<T = any>(p: string, fallback?: T | null): T;
export declare function write(p: string, v: unknown): void;
export declare function now(): string;
export declare function norm(s: unknown): string;
export declare function idFor(...parts: unknown[]): string;
export declare function daysBetween(a: string | Date, b: string | Date): number;
export declare function hostOf(u: string): string;
export declare const PROVIDER_STATES: Record<string, unknown>;
export declare function assertHonestProviderState(name: string, entry: unknown): void;
export declare function writeProviderStatus(name: string, entry: unknown, statusDoc?: unknown): unknown;
export declare const GSC_HOST_ENV: Record<string, string>;
export declare function gscToken(sa: { client_email: string; private_key: string }, scope?: string): Promise<string>;
export declare function pageKey(u: string): string;
export declare function isEngineUrl(u: string): boolean;
export declare function sitemapUrlsFor(host: string): string[];
