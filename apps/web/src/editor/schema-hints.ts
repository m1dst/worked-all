/**
 * Schema hints for the rules editor: completions for property names (and enum values) and hover
 * help, read from the site's own published schema (`/schema/contest@1.schema.json`, 022), whose
 * every setting has a description. Display only: the engine still decides what is valid.
 */
import type { CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import { hoverTooltip, type Tooltip } from '@codemirror/view';

type SyntaxNode = ReturnType<typeof syntaxTree>['topNode'];

/** The parts of a JSON Schema node the hints read. */
export interface SchemaNode {
  $ref?: string;
  type?: string | string[];
  description?: string;
  properties?: Record<string, SchemaNode>;
  additionalProperties?: boolean | SchemaNode;
  items?: SchemaNode;
  anyOf?: SchemaNode[];
  oneOf?: SchemaNode[];
  allOf?: SchemaNode[];
  enum?: unknown[];
  const?: unknown;
  $defs?: Record<string, SchemaNode>;
  required?: string[];
}

let loaded: Promise<SchemaNode | null> | null = null;

/** The contest schema, fetched once per page (it's a static file the site serves). */
export function loadSchema(url = '/schema/contest@1.schema.json'): Promise<SchemaNode | null> {
  loaded ??= fetch(url).then(
    (r) => (r.ok ? (r.json() as Promise<SchemaNode>) : null),
    () => null,
  );
  return loaded;
}

function resolve(root: SchemaNode, n: SchemaNode | undefined, depth = 0): SchemaNode[] {
  if (!n || depth > 12) return [];
  if (n.$ref?.startsWith('#/$defs/')) return resolve(root, root.$defs?.[n.$ref.slice('#/$defs/'.length)], depth + 1);
  const alts = [...(n.anyOf ?? []), ...(n.oneOf ?? []), ...(n.allOf ?? [])];
  return [n, ...alts.flatMap((a) => resolve(root, a, depth + 1))];
}

type Step = string | number;

/** The schema nodes that may apply at `path` (alternatives merged). */
export function nodesAt(root: SchemaNode, path: readonly Step[]): SchemaNode[] {
  let here = resolve(root, root);
  for (const step of path) {
    const next: SchemaNode[] = [];
    for (const n of here) {
      if (typeof step === 'number') next.push(...resolve(root, n.items));
      else {
        const p = n.properties?.[step];
        if (p) next.push(...resolve(root, p));
        else if (n.additionalProperties && typeof n.additionalProperties === 'object') next.push(...resolve(root, n.additionalProperties));
      }
    }
    here = next;
    if (!here.length) break;
  }
  return here;
}

/** Every property the nodes allow, with the first description found. */
export function propertiesOf(nodes: readonly SchemaNode[]): Map<string, SchemaNode> {
  const out = new Map<string, SchemaNode>();
  for (const n of nodes) for (const [k, v] of Object.entries(n.properties ?? {})) if (!out.has(k) || (!out.get(k)!.description && v.description)) out.set(k, v);
  return out;
}

const unquote = (s: string) => {
  try {
    return JSON.parse(s) as string;
  } catch {
    return s.replace(/^"|"$/g, '');
  }
};

/** The JSON path from the document root to the value or object `node` sits in. */
function pathTo(state: EditorState, node: SyntaxNode | null): Step[] {
  const out: Step[] = [];
  for (let n = node; n; n = n.parent) {
    const parent = n.parent;
    if (n.name === 'Property') {
      const key = n.getChild('PropertyName');
      if (key) out.unshift(unquote(state.doc.sliceString(key.from, key.to)));
    } else if (parent?.name === 'Array') {
      let i = 0;
      for (let c = parent.firstChild; c && c.from < n.from; c = c.nextSibling) if (!['[', ']', ','].includes(c.name) && c.name !== '⚠') i++;
      out.unshift(i);
    }
  }
  return out;
}

const describe = (n: SchemaNode | undefined, nodes: SchemaNode[], root: SchemaNode) => {
  const all = n ? resolve(root, n) : nodes;
  const description = all.find((x) => x.description)?.description;
  const values = all.flatMap((x) => [...(x.enum ?? []), ...(x.const !== undefined ? [x.const] : [])]).filter((v) => typeof v === 'string');
  return { description, values: [...new Set(values as string[])] };
};

/** The nearest enclosing Object or Array node (or null at the top level). */
function container(node: SyntaxNode | null): SyntaxNode | null {
  for (let n = node; n; n = n.parent) if (n.name === 'Object' || n.name === 'Array') return n;
  return null;
}

/**
 * Completions: property names where a key goes (after `{` or `,`), and the allowed strings where
 * a value goes (after `:`). Positions come from the text before the cursor, so a half-typed key
 * that doesn't parse yet still gets suggestions.
 */
export function schemaCompletions(getRoot: () => SchemaNode | null) {
  return (ctx: CompletionContext): CompletionResult | null => {
    const root = getRoot();
    if (!root) return null;
    const word = ctx.matchBefore(/"?[\w$.-]*/);
    if (!word || (word.from === word.to && !ctx.explicit)) return null;
    const before = ctx.state.doc.sliceString(Math.max(0, word.from - 400), word.from);
    const prev = before.replace(/\s+$/, '').slice(-1);
    const tree = syntaxTree(ctx.state);
    const inner = tree.resolveInner(word.from, -1);
    const box = inner.name === 'Object' || inner.name === 'Array' ? inner : container(inner);
    if (prev === '{' || prev === ',') {
      if (box && box.name !== 'Object') return null;
      const nodes = nodesAt(root, box ? pathTo(ctx.state, box) : []);
      const props = propertiesOf(nodes);
      if (!props.size) return null;
      const present = new Set<string>();
      for (let c = box?.firstChild ?? null; c; c = c.nextSibling) {
        const k = c.name === 'Property' ? c.getChild('PropertyName') : null;
        if (k && !(word.from >= k.from && word.from <= k.to)) present.add(unquote(ctx.state.doc.sliceString(k.from, k.to)));
      }
      // closeBrackets may already have added the closing quote after the cursor.
      const after = ctx.state.doc.sliceString(ctx.pos, ctx.pos + 1);
      return {
        from: word.from,
        to: after === '"' ? ctx.pos + 1 : ctx.pos,
        options: [...props.entries()]
          .filter(([k]) => !present.has(k) && k !== '$schema')
          .map(([k, v]) => {
            const d = describe(v, [], root);
            return { label: `"${k}"`, displayLabel: k, apply: `"${k}": `, type: 'property', ...(d.description ? { info: d.description } : {}) };
          }),
        validFor: /^"?[\w$.-]*"?$/,
      };
    }
    if (prev === ':') {
      const key = /"((?:[^"\\]|\\.)*)"\s*:\s*$/.exec(before)?.[1];
      if (!key) return null;
      const path = [...(box ? pathTo(ctx.state, box) : []), key];
      const d = describe(undefined, nodesAt(root, path), root);
      if (!d.values.length) return null;
      const after = ctx.state.doc.sliceString(ctx.pos, ctx.pos + 1);
      return { from: word.from, to: after === '"' ? ctx.pos + 1 : ctx.pos, options: d.values.map((v) => ({ label: JSON.stringify(v), type: 'enum' })) };
    }
    return null;
  };
}

/** Hover help on a property name: its description and allowed values. */
export function schemaHover(getRoot: () => SchemaNode | null) {
  return hoverTooltip((view, pos): Tooltip | null => {
    const root = getRoot();
    if (!root) return null;
    const node = syntaxTree(view.state).resolveInner(pos, 1);
    if (node.name !== 'PropertyName' || !node.parent) return null;
    const nodes = nodesAt(root, pathTo(view.state, node.parent));
    const d = describe(undefined, nodes, root);
    if (!d.description && !d.values.length) return null;
    return {
      pos: node.from,
      end: node.to,
      above: true,
      create() {
        const dom = document.createElement('div');
        dom.className = 'code-editor__hover';
        const name = document.createElement('strong');
        name.textContent = unquote(view.state.doc.sliceString(node.from, node.to));
        dom.append(name);
        if (d.description) {
          const p = document.createElement('p');
          p.textContent = d.description;
          dom.append(p);
        }
        if (d.values.length) {
          const p = document.createElement('p');
          p.textContent = `One of: ${d.values.slice(0, 12).join(', ')}${d.values.length > 12 ? ', …' : ''}`;
          dom.append(p);
        }
        return { dom };
      },
    };
  });
}
