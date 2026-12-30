import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Cpu, Send, Sparkles } from 'lucide-react';
import type {
  AgentChatMessage,
  ClassroomSession,
  InsightEvaluation,
  InsightReport,
  MultimodalWeights,
} from '../types/classroom';
import { buildAnonymizedPayload, runLocalRuleBasedAnalysis } from '../lib/analysis';

interface Props {
  session: ClassroomSession | null;
  weights: MultimodalWeights;
  onAddInsight: (sessionId: string, report: InsightReport) => void;
  onSaveEvaluation: (sessionId: string, insightId: string, evaluation: InsightEvaluation) => void;
}

export function InsightsView({
  session,
  weights,
  onAddInsight,
  onSaveEvaluation,
}: Props) {
  const [selectedInsightId, setSelectedInsightId] = useState<string | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showPayload, setShowPayload] = useState(false);

  const [evalDraft, setEvalDraft] = useState<{
    relevance: number;
    consistency: number;
    usefulness: number;
    note: string;
  }>({ relevance: 4, consistency: 4, usefulness: 4, note: '' });
  const [evalSaved, setEvalSaved] = useState(false);

  const [chatMessages, setChatMessages] = useState<AgentChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  if (!session) {
    return (
      <div className="bg-surface border border-hairline rounded-xl p-10 text-center max-w-xl mx-auto mt-10">
        <h2 className="text-lg font-semibold text-ink">Select or record a session first</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Teaching intelligence reports are generated strictly from saved aggregate session telemetry.
        </p>
      </div>
    );
  }

  const payload = buildAnonymizedPayload(session, weights);
  const activeReport =
    session.insights.find((r) => r.id === selectedInsightId) ?? session.insights[0] ?? null;

  const currentEval = activeReport?.evaluation ?? evalDraft;

  const handleGenerateGemini = async () => {
    setErrorMsg(null);
    setLoadingAi(true);
    try {
      const resp = await fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ telemetry: payload }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'Unable to generate AI insight report.');
      }
      const newReport: InsightReport = {
        id: `ins-ai-${Date.now()}`,
        sessionId: session.id,
        source: 'gemini-helium',
        generatedAt: data.generatedAt ?? new Date().toISOString(),
        summary: data.report.summary,
        attentionHighlights: data.report.attentionHighlights ?? [],
        recommendations: data.report.recommendations ?? [],
        equityAndPrivacyNote: data.report.equityAndPrivacyNote ?? '',
      };
      onAddInsight(session.id, newReport);
      setSelectedInsightId(newReport.id);
      setEvalSaved(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoadingAi(false);
    }
  };

  const handleRunLocal = () => {
    setErrorMsg(null);
    const localReport = runLocalRuleBasedAnalysis(session, weights);
    onAddInsight(session.id, localReport);
    setSelectedInsightId(localReport.id);
    setEvalSaved(false);
  };

  const handleSaveEval = () => {
    if (!activeReport) return;
    const saved: InsightEvaluation = {
      relevance: currentEval.relevance,
      consistency: currentEval.consistency,
      usefulness: currentEval.usefulness,
      note: currentEval.note.trim(),
      evaluatedAt: new Date().toISOString(),
    };
    onSaveEvaluation(session.id, activeReport.id, saved);
    setEvalSaved(true);
    window.setTimeout(() => setEvalSaved(false), 2500);
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = chatInput.trim();
    if (!q || chatLoading) return;
    setChatError(null);
    setChatInput('');

    const userMsg: AgentChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: q,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    setChatLoading(true);

    try {
      const resp = await fetch('/api/agent-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          telemetry: payload,
          question: q,
          history: chatMessages.map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'Could not reach advisor endpoint.');
      }
      setChatMessages([
        ...nextHistory,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.answer,
          source: data.source,
          createdAt: data.generatedAt ?? new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to send question.');
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <div className="text-xs text-ink-muted">
            {session.sessionCode} · Strictly anonymized aggregate telemetry · Human-in-the-loop rubric
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
            Teaching insights agent
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRunLocal}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-ink bg-surface border border-hairline hover:bg-subtle rounded-lg whitespace-nowrap"
          >
            <Cpu className="w-3.5 h-3.5" />
            Run offline rule engine
          </button>
          <button
            type="button"
            onClick={handleGenerateGemini}
            disabled={loadingAi}
            className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover disabled:opacity-60 rounded-lg whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {loadingAi ? 'Analyzing telemetry…' : 'Generate AI insights'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="px-4 py-3 text-sm text-red-900 bg-red-50 border border-red-200 rounded-lg">
          {errorMsg}
        </div>
      )}

      {/* Privacy audit payload collapsible */}
      <div className="bg-surface border border-hairline rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowPayload((v) => !v)}
          className="w-full px-5 py-3 flex items-center justify-between text-xs text-ink-secondary hover:bg-canvas transition-colors"
        >
          <span>
            Privacy audit: Inspect exact anonymized JSON packet (0 images · 0 audio clips · 0 names)
          </span>
          {showPayload ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {showPayload && (
          <pre className="p-4 bg-canvas border-t border-hairline text-[11px] font-mono text-ink-secondary overflow-x-auto max-h-64">
            {JSON.stringify(payload, null, 2)}
          </pre>
        )}
      </div>

      {/* Main layout: report + evaluation rubric */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-8 space-y-5">
          {session.insights.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-ink-muted">Saved reports:</span>
              {session.insights.map((ins, i) => (
                <button
                  key={ins.id}
                  type="button"
                  onClick={() => {
                    setSelectedInsightId(ins.id);
                    setEvalSaved(false);
                  }}
                  className={`px-2.5 py-1 rounded-md border whitespace-nowrap ${
                    activeReport?.id === ins.id
                      ? 'bg-accent-soft border-accent text-accent font-medium'
                      : 'bg-surface border-hairline text-ink-secondary hover:text-ink'
                  }`}
                >
                  #{session.insights.length - i} ·{' '}
                  {ins.source === 'gemini-helium' ? 'Gemini' : 'Local rules'}
                </button>
              ))}
            </div>
          )}

          {activeReport ? (
            <div className="bg-surface border border-hairline rounded-xl p-6 space-y-6">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                  <span>
                    {activeReport.source === 'gemini-helium'
                      ? 'Generated via server-side Gemini analysis'
                      : 'Generated locally via deterministic rule engine'}
                  </span>
                  <span className="font-mono tabular-nums">
                    {new Date(activeReport.generatedAt).toLocaleString()}
                  </span>
                </div>
                <h2 className="mt-2 text-lg font-semibold text-ink">Executive summary</h2>
                <p className="mt-2 text-sm text-ink-secondary leading-relaxed">
                  {activeReport.summary}
                </p>
              </div>

              <div className="pt-5 border-t border-hairline">
                <h3 className="text-sm font-semibold text-ink mb-3">Key attention patterns</h3>
                <div className="divide-y divide-hairline">
                  {activeReport.attentionHighlights.map((h, i) => (
                    <div key={i} className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:gap-6">
                      <div className="sm:w-36 shrink-0 text-xs">
                        <div className="font-mono font-medium text-ink">{h.window}</div>
                        <div className="text-ink-muted">{h.signal}</div>
                      </div>
                      <p className="text-sm text-ink-secondary leading-relaxed mt-1 sm:mt-0">
                        {h.observation}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-5 border-t border-hairline">
                <h3 className="text-sm font-semibold text-ink mb-4">Actionable recommendations</h3>
                <div className="space-y-4">
                  {activeReport.recommendations.map((rec, i) => (
                    <div key={i} className="p-4 bg-canvas border border-hairline rounded-lg space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span
                          className={
                            rec.priority === 'High'
                              ? 'font-medium text-red-700'
                              : rec.priority === 'Medium'
                                ? 'font-medium text-amber-700'
                                : 'font-medium text-ink-secondary'
                          }
                        >
                          {rec.priority} priority
                        </span>
                        <span className="font-mono text-ink-muted">{rec.targetWindow}</span>
                      </div>
                      <div className="text-sm font-semibold text-ink">{rec.title}</div>
                      <p className="text-sm text-ink-secondary leading-relaxed">{rec.action}</p>
                      <p className="text-xs text-ink-muted pt-1">
                        Rationale: {rec.rationale} · Evidence: {rec.metricEvidence}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-hairline text-xs text-ink-muted leading-relaxed">
                <span className="font-medium text-ink-secondary">Ethics & fairness caveat: </span>
                {activeReport.equityAndPrivacyNote}
              </div>
            </div>
          ) : (
            <div className="bg-surface border border-dashed border-hairline-strong rounded-xl p-10 text-center space-y-2">
              <h2 className="text-base font-semibold text-ink">No report generated for this session</h2>
              <p className="text-sm text-ink-secondary max-w-md mx-auto">
                Click <span className="font-medium text-ink">Generate AI insights</span> to analyze anonymized aggregates with Gemini, or <span className="font-medium text-ink">Run offline rule engine</span> for instant zero-network guidance.
              </p>
            </div>
          )}

          {/* Grounded Q&A panel */}
          <div className="bg-surface border border-hairline rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-ink">Ask about this session</h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Answers are grounded strictly in the anonymized summary JSON above.
              </p>
            </div>

            {chatMessages.length > 0 && (
              <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                {chatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`p-3 rounded-lg text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-accent-soft text-ink ml-8'
                        : 'bg-canvas border border-hairline text-ink-secondary mr-8'
                    }`}
                  >
                    <div className="text-[11px] font-medium text-ink-muted mb-1">
                      {msg.role === 'user' ? 'Educator' : 'ClassPulse advisor'}
                    </div>
                    {msg.text}
                  </div>
                ))}
              </div>
            )}

            {chatError && (
              <div className="text-xs text-red-700">{chatError}</div>
            )}

            <form onSubmit={handleSendChat} className="flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="e.g., Why did Rear Left score lower than Front Left?"
                className="flex-1 h-9 px-3 text-sm bg-canvas border border-hairline rounded-lg text-ink"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-ink hover:bg-slate-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                {chatLoading ? 'Sending…' : 'Ask'}
              </button>
            </form>
          </div>
        </section>

        {/* Right: Evaluation Rubric */}
        <section className="xl:col-span-4 bg-surface border border-hairline rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-ink">Evaluate insight quality</h2>
            <p className="text-xs text-ink-muted mt-1 leading-relaxed">
              Rate each report for relevance, consistency with your observation, and classroom usefulness.
            </p>
          </div>

          {!activeReport ? (
            <p className="text-xs text-ink-muted py-4 border-t border-hairline">
              Generate or select a report to record your evaluation score.
            </p>
          ) : (
            <div className="space-y-4 pt-3 border-t border-hairline">
              {(
                [
                  ['relevance', 'Relevance to lecture context'],
                  ['consistency', 'Consistency with room telemetry'],
                  ['usefulness', 'Actionable teaching usefulness'],
                ] as Array<['relevance' | 'consistency' | 'usefulness', string]>
              ).map(([field, label]) => {
                const selectedVal = activeReport.evaluation
                  ? activeReport.evaluation[field]
                  : evalDraft[field];
                return (
                  <div key={field} className="space-y-2">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-ink">{label}</span>
                      <span className="font-mono tabular-nums text-ink-muted">{selectedVal}/5</span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {[1, 2, 3, 4, 5].map((score) => (
                        <button
                          key={score}
                          type="button"
                          onClick={() => {
                            if (activeReport.evaluation) {
                              onSaveEvaluation(session.id, activeReport.id, {
                                ...activeReport.evaluation,
                                [field]: score,
                                evaluatedAt: new Date().toISOString(),
                              });
                            } else {
                              setEvalDraft((d) => ({ ...d, [field]: score }));
                            }
                          }}
                          className={`h-8 rounded-md text-xs font-mono font-medium border transition-colors ${
                            selectedVal === score
                              ? 'bg-accent text-white border-accent'
                              : 'bg-canvas text-ink-secondary border-hairline hover:border-hairline-strong'
                          }`}
                        >
                          {score}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}

              <label className="block space-y-1.5 text-xs">
                <span className="font-medium text-ink">Educator notes</span>
                <textarea
                  rows={3}
                  value={activeReport.evaluation ? activeReport.evaluation.note : evalDraft.note}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (activeReport.evaluation) {
                      onSaveEvaluation(session.id, activeReport.id, {
                        ...activeReport.evaluation,
                        note: val,
                        evaluatedAt: new Date().toISOString(),
                      });
                    } else {
                      setEvalDraft((d) => ({ ...d, note: val }));
                    }
                  }}
                  placeholder="Note whether the flagged dip matched an activity transition or technical pause."
                  className="w-full p-2.5 text-xs bg-canvas border border-hairline rounded-lg text-ink resize-none"
                />
              </label>

              <button
                type="button"
                onClick={handleSaveEval}
                className="w-full h-9 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-white bg-ink hover:bg-slate-800 rounded-lg transition-colors"
              >
                {evalSaved ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Evaluation saved locally
                  </>
                ) : (
                  'Save rubric evaluation'
                )}
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
