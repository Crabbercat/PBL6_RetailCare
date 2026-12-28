/**
 * The ```chart block an answer may contain (docs/chatbot/ADR.md ADR-032). One fixed schema, described in the system
 * prompt; anything else is shown as plain code:
 *
 *   { "type": "bar" | "line", "title": "…", "labels": ["…"], "series": [{ "name": "…", "values": [1, 2] }] }
 */
export interface ChartSpec {
  type: 'bar' | 'line';
  title?: string;
  labels: string[];
  series: { name: string; values: number[] }[];
}

const MAX_POINTS = 24;
const MAX_SERIES = 4;

/** The chart of a ```chart block, or null when the JSON does not follow the schema. */
export function parseChart(source: string): ChartSpec | null {
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    return null;
  }
  const spec = value as Partial<ChartSpec> | null;
  if (!spec || (spec.type !== 'bar' && spec.type !== 'line')) return null;
  if (spec.title !== undefined && typeof spec.title !== 'string') return null;
  const labels = spec.labels;
  if (!Array.isArray(labels) || labels.length === 0 || labels.length > MAX_POINTS || !labels.every((label) => typeof label === 'string')) return null;
  const series = spec.series;
  if (!Array.isArray(series) || series.length === 0 || series.length > MAX_SERIES) return null;
  for (const item of series) {
    if (!item || typeof item.name !== 'string' || !Array.isArray(item.values) || item.values.length !== labels.length
      || !item.values.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0)) return null;
  }
  return { type: spec.type, title: spec.title, labels, series: series.map((item) => ({ name: item.name, values: item.values })) };
}

/** Upper bound of the value axis: the largest value rounded up to 1, 2 or 5 × a power of ten. */
export function niceMax(values: number[]): number {
  const max = Math.max(...values, 0);
  if (max === 0) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  return ([1, 2, 5, 10].find((step) => step * power >= max) ?? 10) * power;
}
