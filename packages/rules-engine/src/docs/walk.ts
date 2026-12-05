/**
 * 022: walks the contest spec in a fixed order, naming every setting by its path, for the
 * descriptions (spec-docs.ts), the coverage test and the reference.
 *
 * Paths: `period.start`; `leaderboards[].title` (array items); `dimensions{}` (map values);
 * `aggregate<best>.per` (a tagged or keyed variant); `points.value|1.fn` (the second form of a
 * setting with alternatives). A composite reused in several places (the contact rules, the
 * aggregate, bonuses, the entity, points) is described once, at its first path; later paths point
 * back to it (`ref`). The `period` section is walked last so shared parts get their main path.
 */
import { CONTEST_SPEC, type Spec } from '../schema/spec.js';

export interface SpecVisit {
  path: string;
  node: Spec;
  /** A named setting (an object property) or one form of a tagged / keyed setting. */
  kind: 'property' | 'variant';
  required: boolean;
  /** When this composite was already described at another path. */
  ref: string | null;
  depth: number;
}

const composite = (s: Spec) => s.t === 'object' || s.t === 'tagged' || s.t === 'keyed' || s.t === 'either' || s.t === 'array' || s.t === 'map';

export function walkSpec(root: Spec & { t: 'object' } = CONTEST_SPEC): SpecVisit[] {
  const out: SpecVisit[] = [];
  const seen = new Map<Spec, string>();

  const inner = (node: Spec, path: string, depth: number): void => {
    switch (node.t) {
      case 'object': {
        const keys = Object.keys(node.props);
        const ordered = depth === 0 ? [...keys.filter((k) => k !== 'period'), ...keys.filter((k) => k === 'period')] : keys;
        for (const k of ordered) {
          const child = node.props[k]!;
          if (child.t === 'const' && path.includes('<')) continue; // a variant's own tag, e.g. "kind": "best"
          prop(child, path ? `${path}.${k}` : k, 'property', node.required?.includes(k) ?? false, depth + 1);
        }
        return;
      }
      case 'array':
        return inner(node.items, `${path}[]`, depth);
      case 'map':
        return inner(node.values, `${path}{}`, depth);
      case 'either':
        node.options.forEach((o, i) => {
          if (composite(o)) inner(o, `${path}|${i}`, depth);
        });
        return;
      case 'tagged':
        for (const [name, v] of Object.entries(node.variants)) prop(v, `${path}<${name}>`, 'variant', false, depth + 1);
        return;
      case 'keyed':
        for (const [name, v] of Object.entries(node.variants)) prop(v, `${path}<${name}>`, 'variant', false, depth + 1);
        return;
      default:
        return;
    }
  };

  const prop = (node: Spec, path: string, kind: SpecVisit['kind'], required: boolean, depth: number): void => {
    const first = composite(node) ? seen.get(node) : undefined;
    out.push({ path, node, kind, required, ref: first ?? null, depth });
    if (first) return;
    if (composite(node)) seen.set(node, path);
    inner(node, path, depth);
  };

  inner(root, '', 0);
  return out;
}
