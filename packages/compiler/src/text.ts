/** Text with variables in braces, such as "You have {global.gold} gold". */

export type TextPart = string | { scope: 'self' | 'global'; name: string };

const VARIABLE = /\{(global\.)?([a-z_][a-z0-9_]*)\}/g;

/** Null when a brace is not part of a variable. */
export function parseText(text: string): TextPart[] | null {
  const parts: TextPart[] = [];
  let end = 0;
  const plain = (to: number) => {
    if (to > end) parts.push(text.slice(end, to));
  };
  for (const m of text.matchAll(VARIABLE)) {
    plain(m.index);
    parts.push({ scope: m[1] ? 'global' : 'self', name: m[2]! });
    end = m.index + m[0].length;
  }
  plain(text.length);
  return parts.some((p) => typeof p === 'string' && /[{}]/.test(p)) ? null : parts;
}

/** Works on the text itself and on a script string as typed, because names need no escapes. */
export function renameInMessage(text: string, scope: 'self' | 'global', from: string, to: string): string {
  return text.replace(VARIABLE, (whole, global: string | undefined, name: string) =>
    name === from && (global ? 'global' : 'self') === scope ? `{${global ?? ''}${to}}` : whole,
  );
}
