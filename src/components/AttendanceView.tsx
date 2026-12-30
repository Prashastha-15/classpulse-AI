import { useMemo, useState } from 'react';
import { Download, Eye, EyeOff, Plus, Search } from 'lucide-react';
import type {
  AttendanceStatus,
  AttendanceThresholds,
  ClassroomSession,
  StudentRecord,
} from '../types/classroom';
import { formatMinutesCompact, recomputeAttendance } from '../lib/analysis';
import { exportAttendanceCsv } from '../lib/storage';
import { CLASSROOM_ZONES } from '../lib/sensing';

interface Props {
  session: ClassroomSession | null;
  thresholds: AttendanceThresholds;
  onChangeThresholds: (next: AttendanceThresholds) => void;
  onOverrideStatus: (sessionId: string, studentId: string, override?: AttendanceStatus) => void;
  onAddStudent: (student: Omit<StudentRecord, 'id'>) => void;
  maskNames: boolean;
  onToggleMaskNames: () => void;
}

type StatusFilter = 'All' | AttendanceStatus;

export function AttendanceView({
  session,
  thresholds,
  onChangeThresholds,
  onOverrideStatus,
  onAddStudent,
  maskNames,
  onToggleMaskNames,
}: Props) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('All');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newZone, setNewZone] = useState<string>(CLASSROOM_ZONES[0]);

  const rows = useMemo(() => {
    if (!session) return [];
    const computed = recomputeAttendance(session.attendance, thresholds);
    return computed.filter((row) => {
      if (filter !== 'All' && row.status !== filter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        row.anonymousCode.toLowerCase().includes(q) ||
        (!maskNames && row.displayName.toLowerCase().includes(q)) ||
        row.seatZone.toLowerCase().includes(q) ||
        (row.trackId?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [session, thresholds, filter, search, maskNames]);

  if (!session) {
    return (
      <div className="bg-surface border border-hairline rounded-xl p-10 text-center max-w-xl mx-auto mt-10">
        <h2 className="text-lg font-semibold text-ink">No attendance record selected</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Record a live classroom session first to inspect automated dwell-duration attendance logs.
        </p>
      </div>
    );
  }

  const allComputed = recomputeAttendance(session.attendance, thresholds);
  const counts = {
    All: allComputed.length,
    Present: allComputed.filter((r) => r.status === 'Present').length,
    Partial: allComputed.filter((r) => r.status === 'Partial').length,
    Absent: allComputed.filter((r) => r.status === 'Absent').length,
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const code = newCode.trim() || `CP-${101 + allComputed.length}`;
    onAddStudent({
      anonymousCode: code,
      displayName: newName.trim(),
      trackSlot: allComputed.length + 1,
      seatZone: newZone,
    });
    setNewName('');
    setNewCode('');
    setShowAddForm(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <div className="text-xs text-ink-muted">
            {session.sessionCode} · Presence-duration tracking · Automatic threshold derivation
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
            Attendance ledger
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleMaskNames}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-ink bg-surface border border-hairline hover:bg-subtle rounded-lg whitespace-nowrap"
          >
            {maskNames ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            {maskNames ? 'Show local names' : 'Anonymize names'}
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-ink bg-surface border border-hairline hover:bg-subtle rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add roster entry
          </button>
          <button
            type="button"
            onClick={() => exportAttendanceCsv({ ...session, attendance: allComputed }, maskNames)}
            className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Add student inline form */}
      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          className="bg-surface border border-hairline rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        >
          <label className="text-xs text-ink-secondary space-y-1">
            <span>Anonymous ID</span>
            <input
              type="text"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder={`CP-${101 + allComputed.length}`}
              className="w-full h-9 px-3 text-sm bg-canvas border border-hairline rounded-lg text-ink font-mono"
            />
          </label>
          <label className="text-xs text-ink-secondary space-y-1">
            <span>Local display name</span>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Student name"
              required
              className="w-full h-9 px-3 text-sm bg-canvas border border-hairline rounded-lg text-ink"
            />
          </label>
          <label className="text-xs text-ink-secondary space-y-1">
            <span>Default seat zone</span>
            <select
              value={newZone}
              onChange={(e) => setNewZone(e.target.value)}
              className="w-full h-9 px-3 text-sm bg-canvas border border-hairline rounded-lg text-ink"
            >
              {CLASSROOM_ZONES.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="h-9 px-4 text-xs font-medium text-white bg-ink hover:bg-slate-800 rounded-lg whitespace-nowrap"
          >
            Save to local roster
          </button>
        </form>
      )}

      {/* Editable threshold rule controls */}
      <div className="bg-surface border border-hairline rounded-xl p-5 grid grid-cols-1 md:grid-cols-3 gap-6">
        <label className="space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-medium text-ink">Present threshold</span>
            <span className="font-mono tabular-nums text-emerald-700 font-medium">
              ≥ {thresholds.presentPct}% dwell
            </span>
          </div>
          <input
            type="range"
            min={50}
            max={95}
            step={5}
            value={thresholds.presentPct}
            onChange={(e) => {
              const val = Number(e.target.value);
              onChangeThresholds({
                ...thresholds,
                presentPct: val,
                partialPct: Math.min(thresholds.partialPct, val - 10),
              });
            }}
            className="cp-slider w-full"
          />
        </label>

        <label className="space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-medium text-ink">Partial / late threshold</span>
            <span className="font-mono tabular-nums text-amber-700 font-medium">
              ≥ {thresholds.partialPct}% dwell
            </span>
          </div>
          <input
            type="range"
            min={15}
            max={Math.max(20, thresholds.presentPct - 10)}
            step={5}
            value={thresholds.partialPct}
            onChange={(e) => onChangeThresholds({ ...thresholds, partialPct: Number(e.target.value) })}
            className="cp-slider w-full"
          />
        </label>

        <label className="space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-medium text-ink">Arrival grace window</span>
            <span className="font-mono tabular-nums text-ink-secondary font-medium">
              {thresholds.graceMinutes} min
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={15}
            step={1}
            value={thresholds.graceMinutes}
            onChange={(e) => onChangeThresholds({ ...thresholds, graceMinutes: Number(e.target.value) })}
            className="cp-slider w-full"
          />
        </label>
      </div>

      {/* Filter & search toolbar */}
      <div className="bg-surface border border-hairline rounded-xl overflow-hidden">
        <div className="p-4 border-b border-hairline flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-subtle rounded-lg w-fit">
            {(['All', 'Present', 'Partial', 'Absent'] as StatusFilter[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  filter === tab
                    ? 'bg-surface text-ink border border-hairline'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {tab} <span className="font-mono tabular-nums text-ink-muted ml-1">{counts[tab]}</span>
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, name, or zone"
              className="w-full h-9 pl-8 pr-3 text-xs bg-canvas border border-hairline rounded-lg text-ink"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-hairline bg-canvas text-[11px] font-medium text-ink-muted">
                <th className="py-2.5 px-4">ID</th>
                <th className="py-2.5 px-4">Participant</th>
                <th className="py-2.5 px-4">Track</th>
                <th className="py-2.5 px-4">Zone</th>
                <th className="py-2.5 px-4 text-right">Dwell time</th>
                <th className="py-2.5 px-4 text-right">Presence</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Rule override</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline text-sm">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-ink-muted">
                    No matching roster records for the selected filter.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.studentId} className="hover:bg-canvas/70 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-xs text-ink-secondary whitespace-nowrap">
                      {row.anonymousCode}
                    </td>
                    <td className="py-2.5 px-4 text-ink font-medium whitespace-nowrap">
                      {maskNames ? `Participant ${row.anonymousCode.slice(-3)}` : row.displayName}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-ink-muted whitespace-nowrap">
                      {row.trackId ?? '—'}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-ink-secondary whitespace-nowrap">
                      {row.seatZone}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-ink whitespace-nowrap">
                      {formatMinutesCompact(row.dwellSeconds)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-ink whitespace-nowrap">
                      {row.presencePct}%
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap text-xs font-medium">
                      <span
                        className={
                          row.status === 'Present'
                            ? 'text-emerald-700'
                            : row.status === 'Partial'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }
                      >
                        {row.status}
                        {row.manualOverride ? ' (manual)' : ''}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <select
                        aria-label={`Override status for ${row.anonymousCode}`}
                        value={row.manualOverride ?? 'Auto'}
                        onChange={(e) => {
                          const val = e.target.value;
                          onOverrideStatus(
                            session.id,
                            row.studentId,
                            val === 'Auto' ? undefined : (val as AttendanceStatus)
                          );
                        }}
                        className="h-7 px-2 text-xs bg-surface border border-hairline rounded text-ink"
                      >
                        <option value="Auto">Auto</option>
                        <option value="Present">Present</option>
                        <option value="Partial">Partial</option>
                        <option value="Absent">Absent</option>
                      </select>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
