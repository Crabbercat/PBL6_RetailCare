import type { ToolDisplay, TurnMetrics } from '../contract';
import { metricsLine } from '../core/metrics';
import { niceMax, type ChartSpec } from './chart';

const COLORS = ['var(--ra-primary)', '#12b76a', '#f79009', '#7a5af8'];
const WIDTH = 360;
const HEIGHT = 200;
const PAD = { left: 44, right: 8, top: 8, bottom: 40 };

const short = (value: number) => value.toLocaleString('vi-VN', { notation: 'compact', maximumFractionDigits: 1 });

/** Bar or line chart in plain SVG, no chart library (ADR-032). */
export function ChartView({ spec }: { spec: ChartSpec }) {
  const max = niceMax(spec.series.flatMap((item) => item.values));
  const plotW = WIDTH - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const band = plotW / spec.labels.length;
  const y = (value: number) => PAD.top + plotH - (value / max) * plotH;
  const barW = (band * 0.7) / spec.series.length;
  return (
    <figure className="ra-chart">
      {spec.title && <figcaption>{spec.title}</figcaption>}
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={spec.title ?? 'Biểu đồ'}>
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(max * t)} y2={y(max * t)} className="ra-chart__grid" />
            <text x={PAD.left - 4} y={y(max * t) + 4} textAnchor="end" className="ra-chart__axis">{short(max * t)}</text>
          </g>
        ))}
        {spec.labels.map((label, i) => (
          <text key={label + i} x={PAD.left + band * (i + 0.5)} y={HEIGHT - PAD.bottom + 14} textAnchor="middle" className="ra-chart__axis">
            {label.length > 10 ? `${label.slice(0, 9)}…` : label}
          </text>
        ))}
        {spec.series.map((item, s) => (spec.type === 'bar'
          ? item.values.map((value, i) => (
            <rect key={`${s}-${i}`} x={PAD.left + band * i + band * 0.15 + barW * s} y={y(value)} width={barW} height={PAD.top + plotH - y(value)} fill={COLORS[s]}>
              <title>{`${item.name} – ${spec.labels[i]}: ${value.toLocaleString('vi-VN')}`}</title>
            </rect>
          ))
          : (
            <g key={s}>
              <polyline fill="none" stroke={COLORS[s]} strokeWidth={2}
                points={item.values.map((value, i) => `${PAD.left + band * (i + 0.5)},${y(value)}`).join(' ')} />
              {item.values.map((value, i) => (
                <circle key={i} cx={PAD.left + band * (i + 0.5)} cy={y(value)} r={3} fill={COLORS[s]}>
                  <title>{`${item.name} – ${spec.labels[i]}: ${value.toLocaleString('vi-VN')}`}</title>
                </circle>
              ))}
            </g>
          )))}
      </svg>
      {spec.series.length > 1 && (
        <ul className="ra-chart__legend">
          {spec.series.map((item, s) => <li key={item.name}><span style={{ background: COLORS[s] }} />{item.name}</li>)}
        </ul>
      )}
    </figure>
  );
}

/** A repair record's history as a vertical timeline, drawn from the tool result (ADR-033). */
export function TimelineView({ display }: { display: ToolDisplay }) {
  return (
    <ol className="ra-timeline">
      {display.steps.map((step, i) => (
        <li key={i} className={i === display.steps.length - 1 ? 'ra-timeline__now' : undefined}>
          <strong>{step.label}</strong>
          <span className="ra-timeline__meta">{[step.by, step.at].filter(Boolean).join(' · ')}</span>
          {step.note && <span className="ra-timeline__note">{step.note}</span>}
        </li>
      ))}
    </ol>
  );
}

/** The numbers of the LLM call behind an answer, for the test page (ADR-025). */
export function MetricsLine({ metrics }: { metrics: TurnMetrics }) {
  return <div className="ra-metrics">{metricsLine(metrics)}</div>;
}
