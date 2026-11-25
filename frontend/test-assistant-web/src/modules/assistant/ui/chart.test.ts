import { describe, expect, it } from 'vitest';
import { niceMax, parseChart } from './chart';

describe('```chart blocks (ADR-032)', () => {
  const valid = { type: 'bar', title: 'Chi phí', labels: ['7006', '7007'], series: [{ name: 'Chi phí', values: [1500000, 800000] }] };

  it('reads a chart that follows the schema', () => {
    expect(parseChart(JSON.stringify(valid))).toEqual(valid);
    expect(parseChart(JSON.stringify({ ...valid, type: 'line', title: undefined }))).toMatchObject({ type: 'line' });
  });

  it('refuses anything else, so it is shown as code', () => {
    for (const broken of [
      '{not json', JSON.stringify({ ...valid, type: 'pie' }), JSON.stringify({ ...valid, labels: [] }),
      JSON.stringify({ ...valid, series: [{ name: 'x', values: [1] }] }), JSON.stringify({ ...valid, series: [{ name: 'x', values: [1, -2] }] }),
      JSON.stringify({ ...valid, series: [{ name: 'x', values: [1, '2'] }] }), JSON.stringify({ ...valid, labels: Array(25).fill('a'), series: [{ name: 'x', values: Array(25).fill(1) }] }),
    ]) expect(parseChart(broken)).toBeNull();
  });

  it('rounds the axis up to 1, 2 or 5 × a power of ten', () => {
    expect(niceMax([1500000, 800000])).toBe(2000000);
    expect(niceMax([3])).toBe(5);
    expect(niceMax([0])).toBe(1);
  });
});
