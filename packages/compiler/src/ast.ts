/** Untyped syntax tree. Scripts parse to it and editor actions are lowered to it. */
export interface Pos {
  line: number;
  column: number;
}

export type BinaryOp = '+' | '-' | '*' | '/' | '%' | '==' | '!=' | '<' | '<=' | '>' | '>=' | '&&' | '||';

export type Expr =
  | { kind: 'number'; value: number; fixed: boolean; pos: Pos }
  /** `raw` is the text as typed, with quotes and escapes. */
  | { kind: 'string'; value: string; raw: string; pos: Pos }
  /** `namePos` is where the name itself starts, after any `other.` or `global.`. */
  | { kind: 'name'; scope: 'self' | 'other' | 'global'; name: string; pos: Pos; namePos: Pos }
  | { kind: 'unary'; op: '-' | '!'; operand: Expr; pos: Pos }
  | { kind: 'binary'; op: BinaryOp; left: Expr; right: Expr; pos: Pos }
  | CallExpr;

export interface CallExpr {
  kind: 'call';
  name: string;
  args: Expr[];
  pos: Pos;
}

export type Stmt =
  | { kind: 'assign'; target: Extract<Expr, { kind: 'name' }>; op: '=' | '+=' | '-='; value: Expr; pos: Pos }
  /** A local variable, known until the end of the block it is in. */
  | { kind: 'var'; name: string; value: Expr; pos: Pos }
  | { kind: 'block'; body: Stmt[]; pos: Pos }
  | { kind: 'if'; condition: Expr; then: Stmt[]; else: Stmt[]; pos: Pos }
  /** `step` runs after the body each time, also after `continue`. */
  | { kind: 'while'; condition: Expr; body: Stmt[]; step: Stmt[]; pos: Pos }
  | { kind: 'repeat'; times: Expr; body: Stmt[]; pos: Pos }
  | { kind: 'break' | 'continue'; pos: Pos }
  | { kind: 'return'; value: Expr | null; pos: Pos }
  | { kind: 'call'; call: CallExpr; pos: Pos };
