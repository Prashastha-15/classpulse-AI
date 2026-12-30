import { ArrowRight, Play } from 'lucide-react';
import type { ClassroomSession, MultimodalWeights, NavTab } from '../types/classroom';
import { formatDuration, normalizeWeights, summarizeSessionMetrics } from '../lib/analysis';
import { EngagementTimelineChart } from './charts/EngagementTimelineChart';
import { ZoneMatrixChart } from './charts/ZoneMatrixChart';

interface Props {
  sessions: ClassroomSession[];
  activeSession: ClassroomSession | null;
  onSelectSession: (id: string) => void;
  weights: MultimodalWeights;
  onChangeWeights: (next: MultimodalWeights) => void;
  onNavigate: (tab: NavTab) => void;
  isLiveRunning: boolean;
}

export function OverviewView({
  sessions,
  activeSession,
  onSelectSession,
  weights,
  onChangeWeights,
  onNavigate,
  isLiveRunning,
}: Props) {
  if (!activeSession) {
    return (
      <div className="bg-surface border border-hairline rounded-xl p-10 text-center max-w-xl mx-auto mt-10">
        <h2 className="text-lg font-semibold text-ink">No classroom sessions saved locally</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Start a live sensing session using your browser camera and microphone, or run the built-in simulated classroom feed to generate attendance and engagement analytics.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('live')}
          className="mt-6 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Play className="w-4 h-4" />
          Open Live Session
        </button>
      </div>
    );
  }

  const m = summarizeSessionMetrics(activeSession, weights);
  const norm = normalizeWeights(weights);
  const latestInsight = activeSession.insights[0] ?? null;

  const sessionDate = new Date(activeSession.dateISO).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="space-y-6">
      {/* Header strip with session picker */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="font-mono">{activeSession.courseCode}</span>
            <span aria-hidden="true">·</span>
            <span>{sessionDate}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatDuration(activeSession.durationSeconds)}</span>
            <span aria-hidden="true">·</span>
            <span>
              {activeSession.sensingMode === 'camera'
                ? 'On-device camera & audio'
                : 'Simulated classroom feed'}
            </span>
            {activeSession.isSampleData && (
              <>
                <span aria-hidden="true">·</span>
                <span>Starter dataset</span>
              </>
            )}
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
            {activeSession.topic}
          </h1>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <label htmlFor="session-picker" className="text-xs text-ink-muted whitespace-nowrap">
            Session
          </label>
          <select
            id="session-picker"
            value={activeSession.id}
            onChange={(e) => onSelectSession(e.target.value)}
            className="h-9 px-3 text-sm bg-surface border border-hairline rounded-lg text-ink focus-visible:outline-accent"
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.sessionCode} — {s.courseCode}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 4-column flat KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-surface border border-hairline rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-hairline overflow-hidden">
        <div className="p-5">
          <div className="text-xs text-ink-muted">Composite engagement</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-semibold font-mono tabular-nums text-ink">
              {m.avgComposite}
            </span>
            <span className="text-xs text-ink-muted tabular-nums">/ 100</span>
          </div>
          <div className="mt-1.5 text-xs text-ink-secondary tabular-nums">
            Peak {m.peakScore} at {m.peakWindow} · Dip {m.dipScore} at {m.dipWindow}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs text-ink-muted">Weighted attendance</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-semibold font-mono tabular-nums text-ink">
              {m.attendanceRatePct}%
            </span>
            <span className="text-xs text-ink-muted tabular-nums">
              {m.presentCount}/{m.enrolledCount} full
            </span>
          </div>
          <div className="mt-1.5 text-xs text-ink-secondary tabular-nums">
            {m.partialCount} partial · {m.absentCount} absent
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs text-ink-muted">Audio participation</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-semibold font-mono tabular-nums text-ink">
              {m.avgAudio}
            </span>
            <span className="text-xs text-ink-muted tabular-nums">avg index</span>
          </div>
          <div className="mt-1.5 text-xs text-ink-secondary tabular-nums">
            {Math.round(activeSession.speechRatioPct)}% active speech · {activeSession.silenceBlocks} quiet blocks
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs text-ink-muted">Visual stability</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-semibold font-mono tabular-nums text-ink">
              {m.avgVisual}
            </span>
            <span className="text-xs text-ink-muted tabular-nums">avg index</span>
          </div>
          <div className="mt-1.5 text-xs text-ink-secondary tabular-nums">
            Interaction cadence {m.avgInteraction} / 100
          </div>
        </div>
      </div>

      {/* Main 2-column analytics grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <section className="xl:col-span-8 bg-surface border border-hairline rounded-xl p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base font-semibold text-ink">Multimodal engagement timeline</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Composite index recalculated live from your visual, audio, and interaction weights.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('live')}
              className="text-xs font-medium text-accent hover:text-accent-hover inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              {isLiveRunning ? 'Return to live capture' : 'Launch new capture'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex-1 flex flex-col justify-center">
            <EngagementTimelineChart data={m.weightedTimeline} />
          </div>
        </section>

        <section className="xl:col-span-4 bg-surface border border-hairline rounded-xl p-6 flex flex-col justify-between gap-6">
          <div>
            <h2 className="text-base font-semibold text-ink">Zone engagement balance</h2>
            <p className="text-xs text-ink-muted mt-0.5 mb-5">
              Mean score by classroom quadrant using anonymous tracks.
            </p>
            <ZoneMatrixChart zones={activeSession.zoneOccupancy} />
          </div>

          <div className="pt-5 border-t border-hairline space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-ink">Fusion weights</h3>
              <span className="text-[11px] font-mono tabular-nums text-ink-muted">
                V {norm.visual}% · A {norm.audio}% · I {norm.interaction}%
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <label className="block space-y-1">
                <div className="flex justify-between text-ink-secondary">
                  <span>Visual stability</span>
                  <span className="font-mono tabular-nums">{norm.visual}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={weights.visual}
                  onChange={(e) => onChangeWeights({ ...weights, visual: Number(e.target.value) })}
                  className="cp-slider w-full"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-ink-secondary">
                  <span>Audio participation</span>
                  <span className="font-mono tabular-nums">{norm.audio}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={weights.audio}
                  onChange={(e) => onChangeWeights({ ...weights, audio: Number(e.target.value) })}
                  className="cp-slider w-full"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-ink-secondary">
                  <span>Interaction cadence</span>
                  <span className="font-mono tabular-nums">{norm.interaction}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={weights.interaction}
                  onChange={(e) => onChangeWeights({ ...weights, interaction: Number(e.target.value) })}
                  className="cp-slider w-full"
                />
              </label>
            </div>
          </div>
        </section>
      </div>

      {/* Bottom row: Latest insight + Attendance breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <section className="xl:col-span-8 bg-surface border border-hairline rounded-xl p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-ink">Latest teaching insight</h2>
              {latestInsight && (
                <span className="text-xs text-ink-muted">
                  {latestInsight.source === 'gemini-helium' ? 'Gemini analysis' : 'Local rule engine'}
                </span>
              )}
            </div>

            {latestInsight ? (
              <div className="mt-3 space-y-4">
                <p className="text-sm text-ink-secondary leading-relaxed max-w-3xl">
                  {latestInsight.summary}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-hairline">
                  {latestInsight.recommendations.slice(0, 2).map((rec, idx) => (
                    <div key={idx} className="space-y-1">
                      <div className="text-xs text-ink-muted">
                        {rec.priority} priority · {rec.targetWindow}
                      </div>
                      <div className="text-sm font-medium text-ink">{rec.title}</div>
                      <p className="text-xs text-ink-secondary leading-relaxed">{rec.action}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-ink-secondary">
                No teaching intelligence report has been generated for this session yet. Open the Insights Agent to run either an anonymized Gemini synthesis or an offline deterministic rule-based evaluation.
              </p>
            )}
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-hairline">
            <span className="text-xs text-ink-muted">
              {latestInsight?.evaluation
                ? `Educator rating: Relevance ${latestInsight.evaluation.relevance}/5 · Consistency ${latestInsight.evaluation.consistency}/5 · Usefulness ${latestInsight.evaluation.usefulness}/5`
                : 'Awaiting educator rubric review'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('insights')}
              className="text-xs font-medium text-accent hover:text-accent-hover inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              {latestInsight ? 'Review & evaluate insights' : 'Generate insights'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>

        <section className="xl:col-span-4 bg-surface border border-hairline rounded-xl p-6 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-ink">Attendance snapshot</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Present ≥ {activeSession.thresholds.presentPct}% dwell · Grace {activeSession.thresholds.graceMinutes}m
            </p>

            <div className="mt-5 space-y-3 text-sm">
              <div className="flex items-center justify-between py-2 border-b border-hairline">
                <span className="text-emerald-700 font-medium">Present</span>
                <span className="font-mono tabular-nums font-semibold text-ink">{m.presentCount}</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-hairline">
                <span className="text-amber-700 font-medium">Partial / Late</span>
                <span className="font-mono tabular-nums font-semibold text-ink">{m.partialCount}</span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-red-700 font-medium">Absent</span>
                <span className="font-mono tabular-nums font-semibold text-ink">{m.absentCount}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="w-full py-2 px-4 text-xs font-medium text-ink bg-subtle hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            Open attendance ledger
          </button>
        </section>
      </div>
    </div>
  );
}
