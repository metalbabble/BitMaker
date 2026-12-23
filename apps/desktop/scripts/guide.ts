/** Turns docs/guide into the pages of the app's Guide window. Knows only the Markdown those pages use. */
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function inline(text: string): string {
  return text
    .split(/(`[^`]+`)/)
    .map((part) => {
      if (part.startsWith('`') && part.length > 2) return `<code>${escape(part.slice(1, -1))}</code>`;
      return escape(part)
        .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1">')
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label: string, to: string) => `<a href="${to.replace(/\.md(?=#|$)/, '.html')}">${label}</a>`)
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    })
    .join('');
}

export const slug = (heading: string) => heading.toLowerCase().replace(/[^a-z0-9 -]/g, '').trim().replaceAll(' ', '-');

/** The body of a page. Blocks are separated by empty lines; list items may contain indented blocks. */
export function toHtml(markdown: string): string {
  const lines = markdown.split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; ) {
    const line = lines[i]!;
    const list = /^(- |\d+\. )/.exec(line);
    if (line.trim() === '') i++;
    else if (line.startsWith('```')) {
      const end = lines.indexOf('```', i + 1);
      if (end < 0) throw new Error(`code is not closed: ${line}`);
      out.push(`<pre><code>${escape(lines.slice(i + 1, end).join('\n'))}</code></pre>`);
      i = end + 1;
    } else if (/^#+ /.test(line)) {
      const [marks, text] = [line.indexOf(' '), line.replace(/^#+ /, '')];
      out.push(`<h${marks} id="${slug(text)}">${inline(text)}</h${marks}>`);
      i++;
    } else if (line.startsWith('|')) {
      const rows: string[][] = [];
      // A | inside code is part of the cell
      for (; lines[i]?.startsWith('|'); i++) rows.push([...lines[i]!.slice(1, -1).matchAll(/((?:`[^`]*`|[^|`])*)(?:\||$)/g)].map((m) => m[1]!.trim()));
      const width = rows[1]!.filter((c) => /^:?-+:?$/.test(c)).length;
      const row = (cells: string[], tag: string) => `<tr>${cells.slice(0, width).map((c) => `<${tag}>${inline(c)}</${tag}>`).join('')}</tr>`;
      out.push(`<table><thead>${row(rows[0]!, 'th')}</thead><tbody>${rows.slice(2).map((r) => row(r, 'td')).join('')}</tbody></table>`);
    } else if (list) {
      const tag = list[1] === '- ' ? 'ul' : 'ol';
      const items: string[] = [];
      // Steps count on after a picture between them
      const start = tag === 'ol' && list[1] !== '1. ' ? ` start="${parseInt(line)}"` : '';
      while (i < lines.length && (tag === 'ul' ? /^- / : /^\d+\. /).test(lines[i]!)) {
        const indent = lines[i]!.indexOf(' ') + 1;
        const item = [lines[i]!.slice(indent)];
        for (i++; i < lines.length && (lines[i]!.startsWith(' '.repeat(indent)) || (lines[i] === '' && lines[i + 1]?.startsWith(' '.repeat(indent)))); i++) {
          item.push(lines[i]!.slice(indent));
        }
        while (lines[i] === '' && (tag === 'ul' ? /^- / : /^\d+\. /).test(lines[i + 1] ?? '')) i++;
        items.push(`<li>${toHtml(item.join('\n'))}</li>`);
      }
      out.push(`<${tag}${start}>${items.join('')}</${tag}>`);
    } else {
      const start = i;
      while (i < lines.length && lines[i]!.trim() !== '' && !/^(```|#+ |\||- |\d+\. )/.test(lines[i]!)) i++;
      out.push(`<p>${inline(lines.slice(start, i).join(' '))}</p>`);
    }
  }
  return out.join('\n');
}

const STYLE = `
:root { color-scheme: light dark; --text: light-dark(#23211f, #ebe8e4); --line: light-dark(#bdb9b2, #474442); --raised: light-dark(#faf9f7, #383635);
  font: 15px/1.6 system-ui, sans-serif; color: var(--text); background: light-dark(#eceae6, #2a2928); }
body { max-width: 720px; margin: 0 auto; padding: 24px 28px 64px; }
nav { border-bottom: 1px solid var(--line); padding-bottom: 12px; font-size: 13px; display: flex; flex-wrap: wrap; gap: 4px 16px; }
a { color: light-dark(#b3161f, #ff8a8d); }
nav [aria-current] { color: inherit; font-weight: 650; text-decoration: none; }
h1 { font-size: 28px; line-height: 1.2; letter-spacing: -0.02em; margin: 28px 0 8px; }
h2 { font-size: 19px; margin: 36px 0 4px; }
h3 { font-size: 15px; margin: 24px 0 0; }
li > p { margin: 4px 0; }
img { max-width: 100%; border: 1px solid var(--line); border-radius: 6px; }
code { font: 13px/1.5 ui-monospace, 'SF Mono', Menlo, Consolas, monospace; }
pre { background: var(--raised); border: 1px solid var(--line); border-radius: 6px; padding: 10px 14px; overflow-x: auto; }
table { border-collapse: collapse; width: 100%; font-size: 14px; }
th, td { text-align: left; vertical-align: top; padding: 5px 12px 5px 0; border-bottom: 1px solid var(--line); }
`;

export const PAGES = [
  ['index', 'Guide'],
  ['1-first-game', '1. Gem Hunt'],
  ['2-platform-game', '2. Platform game'],
  ['3-role-playing-game', '3. Role-playing game'],
  ['script', 'Script'],
  ['limits', 'NES limits'],
  ['real-console', 'Real consoles'],
] as const;

export async function buildGuide(from: string, to: string): Promise<void> {
  await mkdir(to, { recursive: true });
  const files = (await readdir(from)).filter((f) => f.endsWith('.md')).sort();
  const known = PAGES.map(([name]) => `${name}.md`).sort();
  if (files.join() !== known.join()) throw new Error(`docs/guide has ${files.join(', ')}, but PAGES lists ${known.join(', ')}`);
  await Promise.all([
    ...PAGES.map(async ([name, title]) => {
      const nav = PAGES.map(([n, t]) => `<a href="${n}.html"${n === name ? ' aria-current="page"' : ''}>${t}</a>`).join('');
      const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self'">
<title>${title} – BitMaker Guide</title><style>${STYLE}</style></head>
<body><nav>${nav}</nav><main>
${toHtml(await readFile(join(from, `${name}.md`), 'utf8'))}
</main></body></html>`;
      await writeFile(join(to, `${name}.html`), page);
    }),
    cp(join(from, 'images'), join(to, 'images'), { recursive: true }),
  ]);
}
