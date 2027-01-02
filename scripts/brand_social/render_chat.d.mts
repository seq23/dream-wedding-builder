export declare const OUTPUTS: string[];
export declare function clearOutputs(out: string): void;
export declare function finish(
  spec: { id: string; title: string; seconds: number; post: Record<string, unknown> },
  work: string,
  out: string,
  exec?: (cmd: string, args: string[]) => unknown,
): void;
