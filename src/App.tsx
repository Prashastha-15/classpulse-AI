import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  ClipboardCheck,
  Menu,
  Radio,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AttendanceStatus,
  AttendanceThresholds,
  ClassroomSession,
  InsightEvaluation,
  InsightReport,
  MultimodalWeights,
  NavTab,
  StudentRecord,
} from './types/classroom';
import {
  clearAllLocalData,
  createStarterSessions,
  DEFAULT_ROSTER,
  DEFAULT_THRESHOLDS,
  DEFAULT_WEIGHTS,
  loadMaskNames,
  loadRoster,
  loadSessions,
  loadThresholds,
  loadWeights,
  saveMaskNames,
  saveRoster,
  saveSessions,
  saveThresholds,
  saveWeights,
} from './lib/storage';
import { OverviewView } from './components/OverviewView';
import { LiveSessionView } from './components/LiveSessionView';
import { AttendanceView } from './components/AttendanceView';
import { InsightsView } from './components/InsightsView';
import { PrivacySessionsView } from './components/PrivacySessionsView';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof BarChart3 }> = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'live', label: 'Live Session', icon: Radio },
  { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
  { id: 'insights', label: 'Insights Agent', icon: Sparkles },
  { id: 'privacy', label: 'Privacy & Sessions', icon: ShieldCheck },
];

const VIEW_TITLES: Record<NavTab, string> = {
  overview: 'Overview',
  live: 'Live Session',
  attendance: 'Attendance',
  insights: 'Insights Agent',
  privacy: 'Privacy & Sessions',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [roster, setRoster] = useState<StudentRecord[]>(() => loadRoster());
  const [sessions, setSessions] = useState<ClassroomSession[]>(() => loadSessions(loadRoster()));
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(() => {
    const initial = loadSessions(loadRoster());
    return initial[0]?.id ?? null;
  });
  const [weights, setWeights] = useState<MultimodalWeights>(() => loadWeights());
  const [thresholds, setThresholds] = useState<AttendanceThresholds>(() => loadThresholds());
  const [maskNames, setMaskNames] = useState<boolean>(() => loadMaskNames());
  const [isLiveRunning, setIsLiveRunning] = useState(false);

  useEffect(() => {
    saveRoster(roster);
  }, [roster]);

  useEffect(() => {
    saveSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    saveWeights(weights);
  }, [weights]);

  useEffect(() => {
    saveThresholds(thresholds);
  }, [thresholds]);

  useEffect(() => {
    saveMaskNames(maskNames);
  }, [maskNames]);

  const activeSession =
    sessions.find((s) => s.id === selectedSessionId) ?? sessions[0] ?? null;

  const handleSaveSession = (newSession: ClassroomSession) => {
    setSessions((prev) => [newSession, ...prev]);
    setSelectedSessionId(newSession.id);
    setActiveTab('overview');
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (selectedSessionId === id) {
        setSelectedSessionId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleClearAllData = () => {
    clearAllLocalData();
    setSessions([]);
    setSelectedSessionId(null);
    setRoster(DEFAULT_ROSTER);
    setWeights(DEFAULT_WEIGHTS);
    setThresholds(DEFAULT_THRESHOLDS);
    setMaskNames(false);
  };

  const handleRestoreStarterData = () => {
    const freshRoster = roster.length > 0 ? roster : DEFAULT_ROSTER;
    const starter = createStarterSessions(freshRoster);
    setSessions((prev) => {
      const customOnly = prev.filter((s) => !s.isSampleData);
      return [...customOnly, ...starter];
    });
    if (!selectedSessionId && starter[0]) {
      setSelectedSessionId(starter[0].id);
    }
  };

  const handleOverrideStatus = (
    sessionId: string,
    studentId: string,
    override?: AttendanceStatus
  ) => {
    setSessions((prev) =>
      prev.map((session) => {
        if (session.id !== sessionId) return session;
        return {
          ...session,
          attendance: session.attendance.map((entry) =>
            entry.studentId === studentId
              ? { ...entry, manualOverride: override }
              : entry
          ),
        };
      })
    );
  };

  const handleAddStudent = (studentData: Omit<StudentRecord, 'id'>) => {
    const newStudent: StudentRecord = {
      ...studentData,
      id: `st-${Date.now()}`,
    };
    setRoster((prev) => [...prev, newStudent]);
    if (activeSession) {
      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== activeSession.id) return s;
          return {
            ...s,
            attendance: [
              ...s.attendance,
              {
                studentId: newStudent.id,
                anonymousCode: newStudent.anonymousCode,
                displayName: newStudent.displayName,
                trackId: null,
                seatZone: newStudent.seatZone,
                dwellSeconds: 0,
                totalSessionSeconds: s.durationSeconds,
                presencePct: 0,
                lastSeenLabel: 'Not detected',
                status: 'Absent',
              },
            ],
          };
        })
      );
    }
  };

  const handleAddInsight = (sessionId: string, report: InsightReport) => {
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId ? { ...s, insights: [report, ...s.insights] } : s
      )
    );
  };

  const handleSaveEvaluation = (
    sessionId: string,
    insightId: string,
    evaluation: InsightEvaluation
  ) => {
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== sessionId) return s;
        return {
          ...s,
          insights: s.insights.map((ins) =>
            ins.id === insightId ? { ...ins, evaluation } : ins
          ),
        };
      })
    );
  };

  const navigate = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-canvas text-ink">
      {/* Mobile drawer backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-ink/25 z-40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-[248px] shrink-0 bg-surface border-r border-hairline flex flex-col transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-14 px-5 flex items-center justify-between border-b border-hairline">
          <div className="flex items-center gap-2.5 whitespace-nowrap">
            <div className="w-7 h-7 rounded-md bg-accent text-white flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <span className="font-display font-semibold text-base tracking-tight text-ink">
              ClassPulse AI
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1 text-ink-muted hover:text-ink"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-accent-soft text-accent'
                    : 'text-ink-secondary hover:text-ink hover:bg-subtle'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-hairline text-xs text-ink-muted space-y-1">
          <div className="font-medium text-ink-secondary">Local-first workspace</div>
          <p className="leading-relaxed">
            Video and audio stay in browser memory. Records persist on this device only.
          </p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (Clean SaaS header contract) */}
        <header className="sticky top-0 z-30 h-14 bg-surface/95 backdrop-blur-xs border-b border-hairline px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 -ml-1.5 text-ink-secondary hover:text-ink rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0 whitespace-nowrap">
              <span className="text-ink-muted hidden sm:inline">ClassPulse AI</span>
              <span className="text-hairline-strong hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-ink truncate">{VIEW_TITLES[activeTab]}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeTab !== 'live' && (
              <button
                type="button"
                onClick={() => navigate('live')}
                className="h-9 px-4 inline-flex items-center gap-2 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {isLiveRunning ? 'Return to recording' : 'Start live session'}
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              sessions={sessions}
              activeSession={activeSession}
              onSelectSession={setSelectedSessionId}
              weights={weights}
              onChangeWeights={setWeights}
              onNavigate={navigate}
              isLiveRunning={isLiveRunning}
            />
          )}

          {activeTab === 'live' && (
            <LiveSessionView
              roster={roster}
              weights={weights}
              thresholds={thresholds}
              isLiveRunning={isLiveRunning}
              onLiveStatusChange={setIsLiveRunning}
              onSaveSession={handleSaveSession}
            />
          )}

          {activeTab === 'attendance' && (
            <AttendanceView
              session={activeSession}
              thresholds={thresholds}
              onChangeThresholds={setThresholds}
              onOverrideStatus={handleOverrideStatus}
              onAddStudent={handleAddStudent}
              maskNames={maskNames}
              onToggleMaskNames={() => setMaskNames((m) => !m)}
            />
          )}

          {activeTab === 'insights' && (
            <InsightsView
              session={activeSession}
              weights={weights}
              onAddInsight={handleAddInsight}
              onSaveEvaluation={handleSaveEvaluation}
            />
          )}

          {activeTab === 'privacy' && (
            <PrivacySessionsView
              sessions={sessions}
              weights={weights}
              onSelectSession={setSelectedSessionId}
              onDeleteSession={handleDeleteSession}
              onClearAllData={handleClearAllData}
              onRestoreStarterData={handleRestoreStarterData}
              onNavigate={navigate}
            />
          )}
        </main>
      </div>
    </div>
  );
}
