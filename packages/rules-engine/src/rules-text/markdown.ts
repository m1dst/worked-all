/** Markdown rendering of a RulesView (002 T038), used for golden tests and the CLI. */
import type { Block, RulesView } from './view.js';

const cell = (s: string) => s.replaceAll('|', '\\|');

function table(caption: string, head: string[], rows: string[][]): string {
  return [
    `**${caption}**`,
    '',
    `| ${head.map(cell).join(' | ')} |`,
    `|${head.map(() => '---').join('|')}|`,
    ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`),
  ].join('\n');
}

function block(b: Block): string {
  switch (b.kind) {
    case 'paragraph':
      return b.text;
    case 'list':
      return b.items.map((i) => `- ${i}`).join('\n');
    case 'table':
      return table(b.caption, b.head, b.rows);
    case 'example':
      return table(b.caption, ['Contact', 'Counts as', 'Points'], b.rows);
    case 'callout':
      return `> ${b.text}`;
  }
}

export function rulesViewToMarkdown(view: RulesView): string {
  const out = [`# ${view.title}`];
  if (view.tagline) out.push(`_${view.tagline}_`);
  for (const s of view.sections) out.push(`## ${s.heading}`, ...s.blocks.map(block));
  return out.join('\n\n') + '\n';
}
