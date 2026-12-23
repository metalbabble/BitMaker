/** Decides which bank holds the code of each object and script. */

/** Code that must stay in one piece: one script, or all events of one object. */
export interface CodeUnit {
  segment: string;
  /** The resource it came from, for messages. */
  where: string;
}

export interface Placement {
  /** Bank of each segment. */
  banks: Map<string, number>;
  /** Units that fit nowhere. */
  homeless: CodeUnit[];
}

/**
 * Fills the last bank first, in the order given, because calls to it need no bank switch. The rest goes
 * wherever it leaves the least space unused.
 */
export function placeCode(units: CodeUnit[], sizes: Record<string, number>, free: number[]): Placement {
  const left = [...free];
  const fixed = left.length - 1;
  const banks = new Map<string, number>();
  const homeless: CodeUnit[] = [];
  for (const unit of units) {
    const size = sizes[unit.segment] ?? 0;
    let best = left[fixed]! >= size ? fixed : -1;
    if (best < 0) {
      left.forEach((bytes, bank) => {
        if (bytes >= size && (best < 0 || bytes < left[best]!)) best = bank;
      });
    }
    if (best < 0) homeless.push(unit);
    else {
      banks.set(unit.segment, best);
      left[best]! -= size;
    }
  }
  return { banks, homeless };
}
