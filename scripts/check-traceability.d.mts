export interface TraceabilityResult {
  ok: boolean;
  errors: string[];
}

export function checkTraceability(rootDir: string): TraceabilityResult;
