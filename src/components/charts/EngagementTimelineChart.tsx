import { useState } from 'react';
import type { TimelinePoint } from '../../types/classroom';

interface Props {
  data: TimelinePoint[];
  height?: number;
}

export function EngagementTimelineChart({ data, height = 270 }: Props) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [showVisual, setShowVisual] = useState(true);
  const [showAudio, setShowAudio] = useState(true);
  const [showInteraction, setShowInteraction] = useState(false);

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-[240px] border border-dashed border-hairline rounded-lg text-sm text-ink-muted">
        No timeline data recorded yet. Start a live session to capture multimodal signals.
      </div>
    );
  }

  const width = 760;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const xAt = (idx: number) =>
    data.length <= 1 ? padL + innerW / 2 : padL + (idx / (data.length - 1)) * innerW;
  const yAt = (val: number) => padT + innerH - (Math.max(0, Math.min(100, val)) / 100) * innerH;

  const buildPath = (key: 'compositeScore' | 'visualScore' | 'audioScore' | 'interactionScore') =>
    data
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(pt[key]).toFixed(1)}`)
      .join(' ');

  const compositePath = buildPath('compositeScore');
  const areaPath = `${compositePath} L ${xAt(data.length - 1).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${xAt(0).toFixed(1)} ${(padT + innerH).toFixed(1)} Z`;

  const gridTicks = [0, 25, 50, 75, 100];
  const labelStep = Math.max(1, Math.ceil(data.length / 8));
  const active = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-4 text-xs text-ink-secondary">
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="w-3 h-[2px] bg-accent rounded-full" aria-hidden="true" />
            Composite
          </span>
          <button
            type="button"
            onClick={() => setShowVisual((v) => !v)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-opacity ${
              showVisual ? 'text-ink-secondary opacity-100' : 'text-ink-muted opacity-45 line-through'
            }`}
          >
            <span className="w-3 h-[2px] bg-slate-500 rounded-full" aria-hidden="true" />
            Visual stability
          </button>
          <button
            type="button"
            onClick={() => setShowAudio((v) => !v)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-opacity ${
              showAudio ? 'text-ink-secondary opacity-100' : 'text-ink-muted opacity-45 line-through'
            }`}
          >
            <span className="w-3 h-[2px] bg-cyan-700 rounded-full" aria-hidden="true" />
            Audio participation
          </button>
          <button
            type="button"
            onClick={() => setShowInteraction((v) => !v)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-opacity ${
              showInteraction ? 'text-ink-secondary opacity-100' : 'text-ink-muted opacity-45 line-through'
            }`}
          >
            <span className="w-3 h-[2px] bg-amber-600 rounded-full" aria-hidden="true" />
            Interaction
          </button>
        </div>

        <div className="text-xs font-mono tabular-nums text-ink-muted min-h-[18px]">
          {active ? (
            <span>
              {active.minuteLabel} · Comp {active.compositeScore} · Vis {active.visualScore} · Aud{' '}
              {active.audioScore} · {active.detectedCount} tracks
            </span>
          ) : (
            <span>Hover chart to inspect sample window</span>
          )}
        </div>
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto overflow-visible select-none"
          role="img"
          aria-label="Multimodal classroom engagement timeline"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="cpAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {gridTicks.map((tick) => {
            const y = yAt(tick);
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke={tick === 0 ? '#CBD5E1' : '#E5E7EB'}
                  strokeWidth="1"
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] font-mono tabular-nums"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          <path d={areaPath} fill="url(#cpAreaGrad)" />

          {showVisual && (
            <path
              d={buildPath('visualScore')}
              fill="none"
              stroke="#64748B"
              strokeWidth="1.5"
              strokeDasharray="4 3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {showAudio && (
            <path
              d={buildPath('audioScore')}
              fill="none"
              stroke="#0E7490"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {showInteraction && (
            <path
              d={buildPath('interactionScore')}
              fill="none"
              stroke="#D97706"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          <path
            d={compositePath}
            fill="none"
            stroke="#1D4ED8"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Speech-active markers along baseline */}
          {data.map((pt, i) => (
            <rect
              key={`sp-${i}`}
              x={xAt(i) - 3}
              y={padT + innerH + 4}
              width="6"
              height="3"
              rx="1"
              fill={pt.speechActive ? '#0E7490' : '#E2E8F0'}
            />
          ))}

          {/* X-axis labels */}
          {data.map((pt, i) => {
            if (i % labelStep !== 0 && i !== data.length - 1) return null;
            return (
              <text
                key={`lbl-${i}`}
                x={xAt(i)}
                y={height - 8}
                textAnchor="middle"
                className="fill-slate-500 text-[10px] font-mono tabular-nums"
              >
                {pt.minuteLabel}
              </text>
            );
          })}

          {/* Hover vertical guideline and markers */}
          {hoverIdx !== null && data[hoverIdx] && (
            <g>
              <line
                x1={xAt(hoverIdx)}
                y1={padT}
                x2={xAt(hoverIdx)}
                y2={padT + innerH}
                stroke="#94A3B8"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <circle
                cx={xAt(hoverIdx)}
                cy={yAt(data[hoverIdx].compositeScore)}
                r="4.5"
                fill="#FFFFFF"
                stroke="#1D4ED8"
                strokeWidth="2.2"
              />
              {showAudio && (
                <circle
                  cx={xAt(hoverIdx)}
                  cy={yAt(data[hoverIdx].audioScore)}
                  r="3.2"
                  fill="#0E7490"
                />
              )}
              {showVisual && (
                <circle
                  cx={xAt(hoverIdx)}
                  cy={yAt(data[hoverIdx].visualScore)}
                  r="3.2"
                  fill="#64748B"
                />
              )}
            </g>
          )}

          {/* Invisible interactive hit columns */}
          {data.map((_, i) => {
            const colW = data.length <= 1 ? innerW : innerW / (data.length - 1);
            return (
              <rect
                key={`hit-${i}`}
                x={xAt(i) - colW / 2}
                y={padT}
                width={Math.max(12, colW)}
                height={innerH + 10}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
              />
            );
          })}
        </svg>
        <div className="flex items-center gap-2 mt-1 text-[11px] text-ink-muted">
          <span className="inline-block w-2.5 h-1 rounded-sm bg-cyan-700" aria-hidden="true" />
          <span>Voice activity intervals along baseline</span>
        </div>
      </div>
    </div>
  );
}
