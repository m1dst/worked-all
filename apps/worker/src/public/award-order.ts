/**
 * The order awards are shown in (owner, 2026-12-13): a contest's period awards (the months) first,
 * in the order its rules list them, then its whole-contest awards (the overall winner), the most
 * important, last. Contests without periods keep the rules' order.
 */
export function awardsInShowingOrder<T extends { id: string; segment: string | null }>(awards: readonly T[], rulesOrder: readonly string[]): T[] {
  const at = (id: string) => {
    const i = rulesOrder.indexOf(id);
    return i < 0 ? rulesOrder.length : i;
  };
  return [...awards].sort((a, b) => Number(a.segment === null) - Number(b.segment === null) || at(a.id) - at(b.id) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
