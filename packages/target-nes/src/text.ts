/** Which text a game uses, and how messages are laid out and stored. See docs/specs/text-and-saves.md. */
import { parseText } from '@bitmaker/compiler';
import type { VariableType } from '@bitmaker/format';
import type { IrCondition, IrStmt, IrText, Program, Ref } from '@bitmaker/compiler';
import { CHOSEN, GLYPHS, MORE } from './font.ts';

export const MESSAGE = { columns: 24, lines: 3 } as const;
const CHOICE = '  Yes   No'; // the runtime moves the cursor between columns 0 and 6

/** Must match runtime/message.s. */
const CODES = { end: 0, line: 1, page: 2, number: 3, firstGlyph: 4 } as const;
const DIGITS = GLYPHS.slice(0, 11);

/** Parts of the engine that only games which need them contain. Each defines a symbol for the assembler. */
export const FEATURES = ['MESSAGES', 'STATUS', 'SAVES'] as const;
export type Feature = (typeof FEATURES)[number];

export interface Usage {
  features: Set<Feature>;
  /** Characters needed as background tiles, for messages. */
  message: Set<string>;
  /** Characters needed as sprite tiles, for the status display. */
  status: Set<string>;
}

export const NOTHING_USED: Usage = { features: new Set(), message: new Set(), status: new Set() };

export function findUsage(program: Program): Usage {
  const used: Usage = { features: new Set(), message: new Set(), status: new Set() };
  const message = (text: IrText, extra: string) => {
    used.features.add('MESSAGES');
    for (const c of ` ${MORE}${extra}`) used.message.add(c);
    for (const part of text) for (const c of typeof part === 'string' ? part : DIGITS) if (c !== '\n') used.message.add(c);
  };
  const condition = (c: IrCondition): void => {
    switch (c.kind) {
      case 'not':
        return condition(c.operand);
      case 'and':
      case 'or':
        condition(c.left);
        return condition(c.right);
      case 'ask':
        return message(c.text, CHOSEN + CHOICE);
      case 'save_exists':
        used.features.add('SAVES');
    }
  };
  const block = (body: IrStmt[]): void => {
    for (const s of body) {
      if (s.kind === 'if') {
        condition(s.condition);
        block(s.then);
        block(s.else);
      } else if (s.kind === 'message') message(s.text, '');
      else if (s.kind === 'draw_text' || s.kind === 'draw_number' || s.kind === 'draw_sprite') {
        used.features.add('STATUS');
        const text = s.kind === 'draw_text' ? s.text : s.kind === 'draw_number' ? DIGITS : '';
        for (const c of text) if (c !== ' ' && c !== '\n') used.status.add(c);
      } else if (s.kind === 'save' || s.kind === 'load') used.features.add('SAVES');
    }
  };
  for (const o of program.objects) [o.create, o.step, ...o.alarms, o.interact, ...o.collisions.map((c) => c.body)].forEach(block);
  return used;
}

type Atom = string | Ref;
const widthOf = (a: Atom) => (typeof a === 'string' ? 1 : a.type === 'byte' ? 3 : 6);
const widthOfAll = (atoms: Atom[]) => atoms.reduce((sum, a) => sum + widthOf(a), 0);

/** Splits text into pages of lines that fit the box. Numbers take the most room they could need. */
export function layOutMessage(text: IrText, asking: boolean): Atom[][][] {
  const lines: Atom[][] = [[]];
  let word: Atom[] = [];
  let spaces = 0;
  const finishWord = () => {
    if (word.length === 0) return;
    if (widthOfAll(lines.at(-1)!) + spaces + widthOfAll(word) > MESSAGE.columns && lines.at(-1)!.length > 0) lines.push([]);
    else lines.at(-1)!.push(...' '.repeat(spaces));
    spaces = 0;
    for (const atom of word) {
      if (widthOfAll(lines.at(-1)!) + widthOf(atom) > MESSAGE.columns) lines.push([]);
      lines.at(-1)!.push(atom);
    }
    word = [];
  };
  for (const atom of text.flatMap((part): Atom[] => (typeof part === 'string' ? [...part] : [part]))) {
    if (atom === ' ' || atom === '\n') {
      finishWord();
      spaces = atom === ' ' ? spaces + 1 : 0;
      if (atom === '\n') lines.push([]);
    } else word.push(atom);
  }
  finishWord();
  while (lines.length > 1 && lines.at(-1)!.length === 0) lines.pop();
  const pages: Atom[][][] = [];
  for (let i = 0; i < lines.length; i += MESSAGE.lines) pages.push(lines.slice(i, i + MESSAGE.lines));
  if (asking) {
    if (pages.at(-1)!.length === MESSAGE.lines) pages.push([]);
    const last = pages.at(-1)!;
    while (last.length < MESSAGE.lines - 1) last.push([]);
    last.push([...CHOICE]);
  }
  return pages;
}

/** How many boxes a message takes, or null if it has a mistake. `typeOf` looks up a variable. */
export function countPages(source: string, asking: boolean, typeOf: (scope: 'self' | 'global', name: string) => VariableType | undefined): number | null {
  const text: IrText = [];
  for (const part of parseText(source) ?? [null]) {
    if (typeof part === 'string') text.push(part);
    else {
      const type = part && typeOf(part.scope, part.name);
      if (!type) return null;
      text.push({ scope: 'global', name: part.name, type });
    }
  }
  return layOutMessage(text, asking).length;
}

export const encodeGlyphs = (text: string): number[] => [...text].map((c) => GLYPHS.indexOf(c) + CODES.firstGlyph);

/** `address` gives the assembler operands of a variable's two bytes. */
export function encodeMessage(text: IrText, asking: boolean, address: (ref: Ref) => { lo: string; hi: string }): (string | number)[] {
  const atom = (a: Atom): (string | number)[] => {
    if (typeof a === 'string') return encodeGlyphs(a);
    const { lo, hi } = address(a);
    const flags = (a.type === 'byte' ? 0 : 1) | (a.scope === 'self' ? 2 : 0);
    return [CODES.number, `<(${lo})`, `>(${lo})`, `<(${hi})`, `>(${hi})`, flags];
  };
  const join = (lists: (string | number)[][], code: number) => lists.flatMap((list, i) => (i ? [code, ...list] : list));
  const pages = layOutMessage(text, asking).map((page) => join(page.map((line) => line.flatMap(atom)), CODES.line));
  return [...join(pages, CODES.page), CODES.end];
}
