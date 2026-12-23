/** Visits everything in compiled code, for questions such as "does this game use text?". */
import type { IrCondition, IrExpr, IrStmt, Program } from './ir.ts';

export interface Visitor {
  statement?(s: IrStmt): void;
  condition?(c: IrCondition): void;
  expression?(e: IrExpr): void;
}

export function walkExpression(e: IrExpr, visit: Visitor): void {
  visit.expression?.(e);
  switch (e.kind) {
    case 'binary':
      walkExpression(e.left, visit);
      walkExpression(e.right, visit);
      break;
    case 'to_fixed':
    case 'floor':
      walkExpression(e.operand, visit);
      break;
    case 'random':
      walkExpression(e.limit, visit);
      break;
    case 'call':
      for (const arg of e.args) walkExpression(arg, visit);
  }
}

function walkCondition(c: IrCondition, visit: Visitor): void {
  visit.condition?.(c);
  switch (c.kind) {
    case 'compare':
      walkExpression(c.left, visit);
      walkExpression(c.right, visit);
      break;
    case 'and':
    case 'or':
      walkCondition(c.left, visit);
      walkCondition(c.right, visit);
      break;
    case 'not':
      walkCondition(c.operand, visit);
      break;
    case 'tile_solid':
      walkExpression(c.x, visit);
      walkExpression(c.y, visit);
  }
}

export function walkStatements(body: IrStmt[], visit: Visitor): void {
  const expressions = (...list: IrExpr[]) => list.forEach((e) => walkExpression(e, visit));
  for (const s of body) {
    visit.statement?.(s);
    switch (s.kind) {
      case 'set':
      case 'move':
        expressions(s.value);
        break;
      case 'if':
        walkCondition(s.condition, visit);
        walkStatements(s.then, visit);
        walkStatements(s.else, visit);
        break;
      case 'while':
        walkCondition(s.condition, visit);
        walkStatements(s.body, visit);
        walkStatements(s.step, visit);
        break;
      case 'repeat':
        expressions(s.times);
        walkStatements(s.body, visit);
        break;
      case 'return':
        if (s.value) expressions(s.value);
        break;
      case 'call':
        expressions(...s.args);
        break;
      case 'create':
      case 'draw_text':
        expressions(s.x, s.y);
        break;
      case 'alarm':
        expressions(s.frames);
        break;
      case 'draw_number':
        expressions(s.value, s.x, s.y);
        break;
      case 'draw_sprite':
        expressions(s.image, s.x, s.y);
    }
  }
}

export function walkProgram(program: Program, visit: Visitor): void {
  for (const s of program.scripts) walkStatements(s.body, visit);
  for (const o of program.objects) {
    for (const body of [o.create, o.step, ...o.alarms, o.interact, ...o.collisions.map((c) => c.body)]) walkStatements(body, visit);
  }
}
