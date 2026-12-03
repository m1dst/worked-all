/** The structured rules page (research R8, data-model RulesView). The website renders it to HTML. */

export type Block =
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'table'; caption: string; head: string[]; rows: string[][] }
  | { kind: 'example'; caption: string; rows: Array<[contact: string, countsAs: string, points: string]> }
  | { kind: 'callout'; text: string };

export interface RulesSection {
  id:
    | 'at-a-glance'
    | 'who-can-enter'
    | 'when'
    | 'what-counts'
    | 'how-you-score'
    | `segment-${string}`
    | 'your-card'
    | 'leaderboards-and-awards'
    | 'aim-and-notes'
    | 'changes';
  heading: string;
  blocks: Block[];
}

export interface RulesView {
  title: string;
  tagline?: string;
  sections: RulesSection[];
}
