import { RESOURCE_FOLDERS, type Diagnostic, type ResourceFolder } from '@bitmaker/format';
import type { Budget } from '@bitmaker/target-nes';
import { store, type Tab } from './store.ts';

/** Which editor a problem belongs to. */
export function tabFor(d: Diagnostic): Tab {
  const [file = '', rest = ''] = d.where.split('#');
  const [folder, name] = file.replace(/\.json$/, '').split('/');
  if (name && RESOURCE_FOLDERS.includes(folder as ResourceFolder)) return { kind: folder as ResourceFolder, name };
  if (rest.startsWith('palettes')) return { kind: 'palettes' };
  return rest.startsWith('globals') ? { kind: 'globals' } : { kind: 'settings' };
}

function goTo(d: Diagnostic): void {
  const event = /#events\[(\d+)\]/.exec(d.where);
  store.openTab(tabFor(d), event ? Number(event[1]) : null);
}

export function StatusPanel({ diagnostics, budgets }: { diagnostics: Diagnostic[]; budgets: Budget[] }) {
  const errors = diagnostics.filter((d) => d.severity === 'error').length;
  const warnings = diagnostics.length - errors;
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const summary = [errors && count(errors, 'error'), warnings && count(warnings, 'warning')].filter(Boolean).join(', ');
  return (
    <footer className="status">
      <section className="problems" aria-label="Problems">
        <h2>Problems{summary && `: ${summary}`}</h2>
        <div className="problem-list">
          {diagnostics.length === 0 && <p className="muted">None. Your game is ready to play.</p>}
          {diagnostics.map((d, i) => (
            <button key={i} className={`problem ${d.severity}`} onClick={() => goTo(d)}>
              <span className="severity">{d.severity === 'error' ? 'Error' : 'Warning'}</span>
              <span className="where">{d.where.split('#')[0]!.replace(/^.*\/|\.json$/g, '')}</span>
              <span>{d.message}</span>
            </button>
          ))}
        </div>
      </section>
      <section className="budgets" aria-label="NES limits">
        <h2>NES limits</h2>
        <div className="meters">
          {budgets.map((b) => {
            const share = b.used / b.limit;
            return (
              <div key={b.id} className={`meter ${share > 1 ? 'over' : share > 0.85 ? 'near' : ''}`}>
                <span>{b.label}</span>
                <span className="mono">
                  {b.used}/{b.limit}
                </span>
                <span className="bar">
                  <span style={{ width: `${Math.min(100, share * 100)}%` }} />
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </footer>
  );
}
