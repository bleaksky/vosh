// The line and area of a chart in a Lua pane, kept pure for its test.

/** A chart's line and the area under it in a box 100 wide and 40 high,
 *  each value a share of `max` from the foot. Empty for no values. A
 *  single value draws flat across. */
export function chartPaths(values: readonly number[], max: number): { line: string; area: string } {
  if (values.length === 0 || !(max > 0)) return { line: '', area: '' };
  const points = values.length === 1 ? [values[0], values[0]] : values;
  const r = (n: number) => Math.round(n * 100) / 100;
  const xy = points.map((v, i) => {
    const share = Math.max(0, Math.min(1, v / max));
    return `${r((i / (points.length - 1)) * 100)} ${r(40 - share * 39)}`;
  });
  return { line: `M${xy.join(' L')}`, area: `M0 40 L${xy.join(' L')} L100 40 Z` };
}
