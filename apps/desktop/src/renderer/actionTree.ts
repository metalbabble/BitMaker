/**
 * Pure edits to nested action lists. A path is a list of positions and branches:
 * [2, 'then', 0] is the first action inside the "then" part of the third action.
 */
import type { Action } from '@bitmaker/format';

export type Path = (number | 'then' | 'else')[];

const REMOVED = { do: 'script', code: '' } as Action;

const elseOf = (a: Action): Action[] | undefined => ('else' in a ? a.else : undefined);

function editList(actions: Action[], path: Path, edit: (list: Action[], index: number) => Action[]): Action[] {
  const [index, branch, ...rest] = path;
  if (typeof index !== 'number') throw new Error('an action path starts with a position');
  if (branch === undefined) return edit(actions, index);
  return actions.map((a, i) => {
    if (i !== index || !('then' in a) || typeof branch === 'number') return a;
    return { ...a, [branch]: editList((branch === 'then' ? a.then : elseOf(a)) ?? [], rest, edit) };
  });
}

export function actionAt(actions: Action[], path: Path): Action | undefined {
  let found: Action | undefined;
  editList(actions, path, (list, i) => {
    found = list[i];
    return list;
  });
  return found;
}

export const insertAction = (actions: Action[], path: Path, action: Action): Action[] =>
  editList(actions, path, (list, i) => list.toSpliced(i, 0, action));

export const replaceAction = (actions: Action[], path: Path, action: Action): Action[] =>
  editList(actions, path, (list, i) => list.toSpliced(i, 1, action));

export const removeAction = (actions: Action[], path: Path): Action[] =>
  editList(actions, path, (list, i) => list.toSpliced(i, 1));

/** Moves an action to sit before whatever is at `to`. Moving it inside itself does nothing. */
export function moveAction(actions: Action[], from: Path, to: Path): Action[] {
  if (from.every((step, i) => to[i] === step) && to.length > from.length) return actions;
  const moving = actionAt(actions, from);
  if (!moving) return actions;
  // Leave a marker behind so removing the original cannot shift the destination.
  const inserted = insertAction(replaceAction(actions, from, REMOVED), to, moving);
  const sweep = (list: Action[]): Action[] =>
    list
      .filter((a) => a !== REMOVED)
      .map((a) => ('then' in a ? { ...a, then: sweep(a.then), ...(elseOf(a) && { else: sweep(elseOf(a)!) }) } : a));
  return sweep(inserted);
}
