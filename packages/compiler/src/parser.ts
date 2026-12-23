import type { BinaryOp, Expr, Pos, Stmt } from './ast.ts';

export class ScriptError extends Error {
  readonly pos: Pos;
  readonly code: string;
  constructor(message: string, pos: Pos, code = 'script-syntax') {
    super(message);
    this.pos = pos;
    this.code = code;
  }
}

interface Token {
  type: 'number' | 'string' | 'name' | 'symbol' | 'end';
  text: string;
  pos: Pos;
}

const TOKEN = /(\s+|\/\/[^\n]*)|(\d+(?:\.\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|("(?:[^"\\\n]|\\[n"\\])*")|(&&|\|\||==|!=|<=|>=|\+=|-=|[-+*/%<>=!(){};,.])/y;

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let line = 1;
  let lineStart = 0;
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < source.length) {
    const at = TOKEN.lastIndex;
    const pos = { line, column: at - lineStart + 1 };
    const m = TOKEN.exec(source);
    if (!m && source[at] === '"') throw new ScriptError('this text needs a closing " on the same line; use \\n for a new line', pos);
    if (!m) throw new ScriptError(`unexpected character '${source[at]}'`, pos);
    if (m[1] !== undefined) {
      for (let i = at; i < TOKEN.lastIndex; i++) {
        if (source[i] === '\n') {
          line++;
          lineStart = i + 1;
        }
      }
      continue;
    }
    tokens.push({ type: m[2] ? 'number' : m[3] ? 'name' : m[4] ? 'string' : 'symbol', text: m[0], pos });
  }
  tokens.push({ type: 'end', text: 'end of script', pos: { line, column: source.length - lineStart + 1 } });
  return tokens;
}

/** Binary operators by precedence, loosest first. */
const LEVELS: BinaryOp[][] = [['||'], ['&&'], ['==', '!='], ['<', '<=', '>', '>='], ['+', '-'], ['*', '/', '%']];

class Parser {
  private readonly tokens: Token[];
  private index = 0;

  constructor(source: string) {
    this.tokens = tokenize(source);
  }

  private get token(): Token {
    return this.tokens[this.index]!;
  }

  private next(): Token {
    const token = this.token;
    if (token.type !== 'end') this.index++;
    return token;
  }

  private is(text: string): boolean {
    return this.token.type !== 'end' && this.token.type !== 'string' && this.token.text === text;
  }

  private accept(text: string): boolean {
    if (!this.is(text)) return false;
    this.next();
    return true;
  }

  private expect(text: string): void {
    if (!this.accept(text)) throw new ScriptError(`expected '${text}' but found '${this.token.text}'`, this.token.pos);
  }

  private identifier(): Token {
    if (this.token.type !== 'name') {
      throw new ScriptError(`expected a name but found '${this.token.text}'`, this.token.pos);
    }
    return this.next();
  }

  end(): void {
    if (this.token.type !== 'end') throw new ScriptError(`unexpected '${this.token.text}'`, this.token.pos);
  }

  statements(): Stmt[] {
    const out: Stmt[] = [];
    while (this.token.type !== 'end' && !this.is('}')) out.push(this.statement());
    return out;
  }

  private block(): Stmt[] {
    this.expect('{');
    const body = this.statements();
    this.expect('}');
    return body;
  }

  private statement(): Stmt {
    const { pos } = this.token;
    if (this.accept('if')) {
      this.expect('(');
      const condition = this.expression();
      this.expect(')');
      const then = this.block();
      let otherwise: Stmt[] = [];
      if (this.accept('else')) otherwise = this.is('if') ? [this.statement()] : this.block();
      return { kind: 'if', condition, then, else: otherwise, pos };
    }
    if (this.is('{')) return { kind: 'block', body: this.block(), pos };
    if (this.accept('while')) {
      this.expect('(');
      const condition = this.expression();
      this.expect(')');
      return { kind: 'while', condition, body: this.block(), step: [], pos };
    }
    if (this.accept('repeat')) {
      this.expect('(');
      const times = this.expression();
      this.expect(')');
      return { kind: 'repeat', times, body: this.block(), pos };
    }
    if (this.accept('for')) {
      this.expect('(');
      const start = this.simple();
      this.expect(';');
      const condition = this.expression();
      this.expect(';');
      const step = this.simple();
      this.expect(')');
      return { kind: 'block', body: [start, { kind: 'while', condition, body: this.block(), step: [step], pos }], pos };
    }
    for (const kind of ['break', 'continue'] as const) {
      if (this.accept(kind)) {
        this.expect(';');
        return { kind, pos };
      }
    }
    if (this.accept('return')) {
      const value = this.is(';') ? null : this.expression();
      this.expect(';');
      return { kind: 'return', value, pos };
    }
    const simple = this.simple();
    this.expect(';');
    return simple;
  }

  /** The statements that also fit in the head of a `for`. */
  private simple(): Stmt {
    const { pos } = this.token;
    if (this.accept('var')) {
      const name = this.identifier();
      this.expect('=');
      return { kind: 'var', name: name.text, value: this.expression(), pos: name.pos };
    }
    const target = this.primary();
    if (target.kind === 'call') return { kind: 'call', call: target, pos };
    if (target.kind !== 'name') throw new ScriptError('expected a statement', pos);
    for (const op of ['=', '+=', '-='] as const) {
      if (this.accept(op)) {
        return { kind: 'assign', target, op, value: this.expression(), pos };
      }
    }
    throw new ScriptError(`expected '=', '+=' or '-=' but found '${this.token.text}'`, this.token.pos);
  }

  expression(level = 0): Expr {
    const ops = LEVELS[level];
    if (!ops) return this.unary();
    let left = this.expression(level + 1);
    for (;;) {
      const op = ops.find((o) => this.is(o));
      if (!op) return left;
      const { pos } = this.next();
      left = { kind: 'binary', op, left, right: this.expression(level + 1), pos };
    }
  }

  private unary(): Expr {
    const { pos } = this.token;
    for (const op of ['-', '!'] as const) {
      if (this.accept(op)) return { kind: 'unary', op, operand: this.unary(), pos };
    }
    return this.primary();
  }

  private primary(): Expr {
    const { pos } = this.token;
    if (this.accept('(')) {
      const inner = this.expression();
      this.expect(')');
      return inner;
    }
    if (this.token.type === 'number') {
      const { text } = this.next();
      return { kind: 'number', value: Number(text), fixed: text.includes('.'), pos };
    }
    if (this.token.type === 'string') {
      const raw = this.next().text;
      const value = raw.slice(1, -1).replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c));
      return { kind: 'string', value, raw, pos };
    }
    const { text } = this.identifier();
    if (this.accept('.')) {
      if (text !== 'other' && text !== 'global') {
        throw new ScriptError(`'${text}.' is not supported; only 'other.' and 'global.' are`, pos);
      }
      const field = this.identifier();
      return { kind: 'name', scope: text, name: field.text, pos, namePos: field.pos };
    }
    if (!this.accept('(')) return { kind: 'name', scope: 'self', name: text, pos, namePos: pos };
    const args: Expr[] = [];
    if (!this.is(')')) {
      do args.push(this.expression());
      while (this.accept(','));
    }
    this.expect(')');
    return { kind: 'call', name: text, args, pos };
  }
}

export function parseScript(source: string): Stmt[] {
  const parser = new Parser(source);
  const body = parser.statements();
  parser.end();
  return body;
}

export function parseExpression(source: string): Expr {
  const parser = new Parser(source);
  const expr = parser.expression();
  parser.end();
  return expr;
}
