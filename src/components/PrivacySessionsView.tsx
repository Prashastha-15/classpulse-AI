import { useState } from 'react';
import { Download, RotateCcw, Trash2 } from 'lucide-react';
import type { ClassroomSession, MultimodalWeights, NavTab } from '../types/classroom';
import { formatDuration, summarizeSessionMetrics } from '../lib/analysis';
import { estimateStorageBytes, exportSessionsJson } from '../lib/storage';

interface Props {
  sessions: ClassroomSession[];
  weights: MultimodalWeights;
  onSelectSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onClearAllData: () => void;
  onRestoreStarterData: () => void;
  onNavigate: (tab: NavTab) => void;
}

export function PrivacySessionsView({
  sessions,
  weights,
  onSelectSession,
  onDeleteSession,
  onClearAllData,
  onRestoreStarterData,
  onNavigate,
}: Props) {
  const [confirmClear, setConfirmClear] = useState(false);

  const storageBytes = estimateStorageBytes();
  const storageKb = (storageBytes / 1024).toFixed(1);

  const allEvaluations = sessions.flatMap((s) =>
    s.insights.filter((i) => Boolean(i.evaluation)).map((i) => i.evaluation!)
  );
  const evalCount = allEvaluations.length;
  const avgRel = evalCount
    ? (allEvaluations.reduce((a, e) => a + e.relevance, 0) / evalCount).toFixed(1)
    : '—';
  const avgCon = evalCount
    ? (allEvaluations.reduce((a, e) => a + e.consistency, 0) / evalCount).toFixed(1)
    : '—';
  const avgUse = evalCount
    ? (allEvaluations.reduce((a, e) => a + e.usefulness, 0) / evalCount).toFixed(1)
    : '—';

  const sampleCount = sessions.filter((s) => s.isSampleData).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <div className="text-xs text-ink-muted">
            Local archive: {storageKb} KB in browser storage · {sessions.length} saved sessions
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
            Privacy governance & session history
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportSessionsJson(sessions)}
            disabled={sessions.length === 0}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-ink bg-surface border border-hairline hover:bg-subtle disabled:opacity-50 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export archive JSON
          </button>
          <button
            type="button"
            onClick={onRestoreStarterData}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-ink bg-surface border border-hairline hover:bg-subtle rounded-lg whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Load starter sessions
          </button>
          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-red-700 bg-surface border border-hairline hover:bg-red-50 rounded-lg whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear local data
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClearAllData();
                  setConfirmClear(false);
                }}
                className="h-9 px-3 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg whitespace-nowrap"
              >
                Confirm delete all
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="h-9 px-3 text-xs font-medium text-ink bg-subtle rounded-lg whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Saved Sessions Table */}
      <section className="bg-surface border border-hairline rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-ink">Recorded session archive</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              {sampleCount > 0
                ? `${sampleCount} starter dataset sessions included for immediate exploration.`
                : 'Showing sessions stored locally in this browser.'}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-hairline bg-canvas text-[11px] font-medium text-ink-muted">
                <th className="py-2.5 px-4">Code</th>
                <th className="py-2.5 px-4">Topic</th>
                <th className="py-2.5 px-4">Source</th>
                <th className="py-2.5 px-4 text-right">Duration</th>
                <th className="py-2.5 px-4 text-right">Engagement</th>
                <th className="py-2.5 px-4 text-right">Attendance</th>
                <th className="py-2.5 px-4 text-right">Reports</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline text-sm">
              {sessions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-ink-muted">
                    No sessions stored locally. Start a live capture or load starter sessions above.
                  </td>
                </tr>
              ) : (
                sessions.map((session) => {
                  const m = summarizeSessionMetrics(session, weights);
                  return (
                    <tr key={session.id} className="hover:bg-canvas/70 transition-colors">
                      <td className="py-2.5 px-4 font-mono text-xs text-ink whitespace-nowrap">
                        {session.sessionCode}
                      </td>
                      <td className="py-2.5 px-4 text-ink max-w-xs truncate">
                        {session.topic}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-ink-secondary whitespace-nowrap">
                        {session.sensingMode === 'camera' ? 'Camera & audio' : 'Simulated'}
                        {session.isSampleData ? ' · Starter' : ''}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-ink-secondary whitespace-nowrap">
                        {formatDuration(session.durationSeconds)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums font-medium text-ink whitespace-nowrap">
                        {m.avgComposite}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-ink-secondary whitespace-nowrap">
                        {m.attendanceRatePct}%
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-ink-secondary whitespace-nowrap">
                        {session.insights.length}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectSession(session.id);
                              onNavigate('overview');
                            }}
                            className="font-medium text-accent hover:text-accent-hover"
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSession(session.id)}
                            className="text-ink-muted hover:text-red-700"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Data Boundary & Evaluation Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <section className="xl:col-span-7 bg-surface border border-hairline rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-ink">Privacy data boundary</h2>
          <p className="text-xs text-ink-secondary leading-relaxed">
            ClassPulse AI separates sensitive raw classroom sensing from aggregate educational analytics so institutions can enforce strict data minimization.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-3 border-t border-hairline text-xs">
            <div className="space-y-2">
              <div className="font-semibold text-emerald-700">Stays strictly on device</div>
              <ul className="space-y-1.5 text-ink-secondary leading-relaxed">
                <li>Camera video frames and pixel motion buffers</li>
                <li>Microphone waveforms and FFT frequency bins</li>
                <li>Student names and local ID mappings</li>
                <li>Manual attendance overrides and rubric notes</li>
              </ul>
            </div>

            <div className="space-y-2">
              <div className="font-semibold text-ink">Sent only on explicit AI request</div>
              <ul className="space-y-1.5 text-ink-secondary leading-relaxed">
                <li>Course code, topic, and session duration</li>
                <li>Numeric engagement timeline (0–100 indices)</li>
                <li>Aggregate zone occupancy and speech ratio %</li>
                <li>Total present / partial / absent counts</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="xl:col-span-5 bg-surface border border-hairline rounded-xl p-6 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-ink">Educator evaluation summary</h2>
            <p className="text-xs text-ink-muted mt-1">
              Mean quality scores across {evalCount} reviewed insight{' '}
              {evalCount === 1 ? 'report' : 'reports'}.
            </p>

            <div className="grid grid-cols-3 gap-4 mt-5 pt-4 border-t border-hairline">
              <div>
                <div className="text-xs text-ink-muted">Relevance</div>
                <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-ink">
                  {avgRel}
                </div>
              </div>
              <div>
                <div className="text-xs text-ink-muted">Consistency</div>
                <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-ink">
                  {avgCon}
                </div>
              </div>
              <div>
                <div className="text-xs text-ink-muted">Usefulness</div>
                <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-ink">
                  {avgUse}
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('insights')}
            className="w-full py-2 px-4 text-xs font-medium text-ink bg-subtle hover:bg-slate-200 rounded-lg transition-colors"
          >
            Review insight reports
          </button>
        </section>
      </div>

      {/* System objectives map */}
      <section className="bg-surface border border-hairline rounded-xl p-6">
        <h2 className="text-base font-semibold text-ink mb-4">Core system objectives</h2>
        <div className="divide-y divide-hairline text-sm">
          {[
            ['01. Understand multimodal AI concepts', 'Combines on-device vision motion, Web Audio speech-band analysis, and agent reasoning in a transparent fusion formula.', 'overview'],
            ['02. Automated attendance tracking', 'Uses anonymous track IDs, dwell-duration counters, grace windows, and editable threshold rules with CSV export.', 'attendance'],
            ['03. Analyze classroom engagement patterns', 'Tracks synchronized visual stability, acoustic participation, and zone-by-zone occupancy across time.', 'live'],
            ['04. Evaluate teaching insights', 'Pairs Gemini and offline rule-based suggestions with an educator rubric for relevance, consistency, and usefulness.', 'insights'],
            ['05. Integrated offline classroom system', 'Persists sessions, roster, weights, and evaluations inside local browser storage with full JSON export.', 'privacy'],
          ].map(([title, desc, target]) => (
            <div
              key={title}
              className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
            >
              <div>
                <div className="font-medium text-ink">{title}</div>
                <p className="text-xs text-ink-secondary mt-0.5">{desc}</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(target as NavTab)}
                className="text-xs font-medium text-accent hover:text-accent-hover whitespace-nowrap shrink-0 self-start sm:self-center"
              >
                Open view
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
