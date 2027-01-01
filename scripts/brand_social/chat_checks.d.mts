export declare function readSeconds(text: string): number;
export declare function holds(spec: unknown): { from: number; to: number; needs: number; what: string; banner?: boolean }[];
export declare function stillLimit(spec: unknown): number;
export declare function timelineProblems(spec: unknown): string[];
export declare function forbiddenInClip(nodes: { text: string; top: number; bottom: number }[], clip: { y: number; height: number }): string[];
export declare function longestStill(changed: boolean[], fps: number): number;
export declare const THREAD: { top: number; height: number };
export declare const CARD: { maxWidth: number; maxHeight: number; bubblePad: number };
