export interface Diagnostic {
  severity: 'error' | 'warning';
  /** Stable machine-readable code, such as `unknown-object`. */
  code: string;
  message: string;
  /** Where the problem is: `objects/obj_player.json#events[0].actions[2]`. */
  where: string;
  /** Position inside script text, 1-based. */
  line?: number;
  column?: number;
}

export function hasErrors(diagnostics: readonly Diagnostic[]): boolean {
  return diagnostics.some((d) => d.severity === 'error');
}

export function formatDiagnostic(d: Diagnostic): string {
  const position = d.line === undefined ? '' : ` (line ${d.line}, column ${d.column})`;
  return `${d.severity}[${d.code}] ${d.where}${position}: ${d.message}`;
}
