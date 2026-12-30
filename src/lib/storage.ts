import type {
  AttendanceEntry,
  AttendanceThresholds,
  ClassroomSession,
  MultimodalWeights,
  StudentRecord,
  TimelinePoint,
} from '../types/classroom';
import { computeCompositeScore, deriveAttendanceStatus } from './analysis';

const STORAGE_KEY_SESSIONS = 'classpulse.sessions.v1';
const STORAGE_KEY_ROSTER = 'classpulse.roster.v1';
const STORAGE_KEY_WEIGHTS = 'classpulse.weights.v1';
const STORAGE_KEY_THRESHOLDS = 'classpulse.thresholds.v1';
const STORAGE_KEY_MASKED = 'classpulse.maskNames.v1';

export const DEFAULT_WEIGHTS: MultimodalWeights = {
  visual: 40,
  audio: 35,
  interaction: 25,
};

export const DEFAULT_THRESHOLDS: AttendanceThresholds = {
  presentPct: 75,
  partialPct: 40,
  graceMinutes: 5,
};

export const DEFAULT_ROSTER: StudentRecord[] = [
  { id: 'st-01', anonymousCode: 'CP-101', displayName: 'Aarav Patel', trackSlot: 1, seatZone: 'Front Left' },
  { id: 'st-02', anonymousCode: 'CP-102', displayName: 'Diya Sharma', trackSlot: 2, seatZone: 'Front Left' },
  { id: 'st-03', anonymousCode: 'CP-103', displayName: 'Rohan Deshmukh', trackSlot: 3, seatZone: 'Front Right' },
  { id: 'st-04', anonymousCode: 'CP-104', displayName: 'Priya Nair', trackSlot: 4, seatZone: 'Front Right' },
  { id: 'st-05', anonymousCode: 'CP-105', displayName: 'Karthik Reddy', trackSlot: 5, seatZone: 'Front Left' },
  { id: 'st-06', anonymousCode: 'CP-106', displayName: 'Meera Iyer', trackSlot: 6, seatZone: 'Front Right' },
  { id: 'st-07', anonymousCode: 'CP-107', displayName: 'Arjun Verma', trackSlot: 7, seatZone: 'Mid Left' },
  { id: 'st-08', anonymousCode: 'CP-108', displayName: 'Sneha Kulkarni', trackSlot: 8, seatZone: 'Mid Left' },
  { id: 'st-09', anonymousCode: 'CP-109', displayName: 'Vikram Joshi', trackSlot: 9, seatZone: 'Mid Right' },
  { id: 'st-10', anonymousCode: 'CP-110', displayName: 'Ananya Rao', trackSlot: 10, seatZone: 'Mid Right' },
  { id: 'st-11', anonymousCode: 'CP-111', displayName: 'Siddharth Menon', trackSlot: 11, seatZone: 'Mid Left' },
  { id: 'st-12', anonymousCode: 'CP-112', displayName: 'Kavya Gupta', trackSlot: 12, seatZone: 'Mid Right' },
  { id: 'st-13', anonymousCode: 'CP-113', displayName: 'Aditya Chatterjee', trackSlot: 13, seatZone: 'Rear Left' },
  { id: 'st-14', anonymousCode: 'CP-114', displayName: 'Ishita Banerjee', trackSlot: 14, seatZone: 'Rear Left' },
  { id: 'st-15', anonymousCode: 'CP-115', displayName: 'Nikhil Kapoor', trackSlot: 15, seatZone: 'Rear Right' },
  { id: 'st-16', anonymousCode: 'CP-116', displayName: 'Tanvi Bhat', trackSlot: 16, seatZone: 'Rear Right' },
];

const LEGACY_STARTER_NAME_MAP: Record<string, string> = {
  'Maya Chen': 'Diya Sharma',
  'Lucas Meyer': 'Rohan Deshmukh',
  'Noah Brooks': 'Karthik Reddy',
  'Sofia Alvarez': 'Meera Iyer',
  'Daniel Okafor': 'Arjun Verma',
  'Hannah Kim': 'Sneha Kulkarni',
  'Liam Gallagher': 'Vikram Joshi',
  'Ethan Wright': 'Siddharth Menon',
  'Chloe Laurent': 'Kavya Gupta',
  'Mateo Silva': 'Aditya Chatterjee',
  'Zoe Nguyen': 'Ishita Banerjee',
  'Omar Hassan': 'Nikhil Kapoor',
  'Grace Lin': 'Tanvi Bhat',
};

function buildTimeline(
  durationMin: number,
  pattern: Array<[number, number, number, number, boolean]>
): TimelinePoint[] {
  const stepSec = Math.round((durationMin * 60) / pattern.length);
  return pattern.map(([visual, audio, interaction, detected, speechActive], idx) => {
    const mins = Math.round(((idx + 1) * stepSec) / 60);
    return {
      minuteLabel: `${mins}m`,
      timestampSec: (idx + 1) * stepSec,
      visualScore: visual,
      audioScore: audio,
      interactionScore: interaction,
      compositeScore: computeCompositeScore(visual, audio, interaction, DEFAULT_WEIGHTS),
      detectedCount: detected,
      speechActive,
      rmsLevel: Number((audio / 130).toFixed(2)),
    };
  });
}

function buildAttendance(
  roster: StudentRecord[],
  durationSeconds: number,
  dwellRatios: number[]
): AttendanceEntry[] {
  return roster.map((student, i) => {
    const ratio = dwellRatios[i] ?? 0.9;
    const dwellSeconds = Math.round(durationSeconds * ratio);
    const presencePct = Math.round(ratio * 100);
    const lastSeenMin = Math.max(1, Math.round((durationSeconds * Math.min(1, ratio + 0.03)) / 60));
    const status = deriveAttendanceStatus(dwellSeconds, durationSeconds, DEFAULT_THRESHOLDS);
    return {
      studentId: student.id,
      anonymousCode: student.anonymousCode,
      displayName: student.displayName,
      trackId: ratio > 0.05 ? `T-${String(i + 1).padStart(2, '0')}` : null,
      seatZone: student.seatZone,
      dwellSeconds,
      totalSessionSeconds: durationSeconds,
      presencePct,
      lastSeenLabel: ratio > 0.05 ? `Min ${lastSeenMin}` : 'Not detected',
      status,
    };
  });
}

export function createStarterSessions(roster: StudentRecord[]): ClassroomSession[] {
  const s1Dur = 50 * 60;
  const s1Timeline = buildTimeline(50, [
    [82, 68, 62, 13, true],
    [86, 74, 71, 14, true],
    [89, 78, 76, 15, true],
    [84, 70, 65, 15, true],
    [76, 58, 52, 15, true],
    [68, 49, 44, 14, false],
    [64, 46, 40, 14, false],
    [73, 66, 63, 14, true],
    [85, 80, 79, 15, true],
    [88, 82, 81, 15, true],
    [81, 71, 69, 14, true],
    [79, 69, 64, 14, true],
  ]);

  const s2Dur = 45 * 60;
  const s2Timeline = buildTimeline(45, [
    [80, 66, 60, 12, true],
    [83, 69, 62, 13, true],
    [78, 60, 55, 13, true],
    [72, 52, 48, 13, false],
    [69, 50, 45, 13, true],
    [71, 56, 53, 13, true],
    [79, 71, 68, 14, true],
    [84, 75, 72, 14, true],
    [77, 64, 59, 13, true],
    [74, 61, 57, 13, true],
  ]);

  const s3Dur = 60 * 60;
  const s3Timeline = buildTimeline(60, [
    [85, 76, 72, 15, true],
    [90, 84, 83, 16, true],
    [92, 86, 86, 16, true],
    [88, 79, 78, 16, true],
    [84, 72, 70, 15, true],
    [80, 68, 65, 15, true],
    [83, 74, 72, 15, true],
    [87, 81, 80, 15, true],
    [89, 83, 82, 15, true],
    [82, 71, 69, 14, true],
  ]);

  const s1Id = 'ses-starter-01';
  const s2Id = 'ses-starter-02';
  const s3Id = 'ses-starter-03';

  return [
    {
      id: s1Id,
      sessionCode: 'CS401-W09-A',
      courseCode: 'CS 401',
      courseTitle: 'Multimodal Systems Lab',
      topic: 'Attention Mechanisms & Privacy-Preserving Edge Inference',
      dateISO: '2026-12-28T10:00:00.000Z',
      durationSeconds: s1Dur,
      sensingMode: 'simulation',
      isSampleData: true,
      thresholds: { ...DEFAULT_THRESHOLDS },
      weights: { ...DEFAULT_WEIGHTS },
      speechRatioPct: 68,
      silenceBlocks: 3,
      peakWindow: '42m',
      dipWindow: '29m',
      timeline: s1Timeline,
      zoneOccupancy: [
        { zone: 'Front Left', occupancyPct: 100, avgEngagement: 85, activeTracks: 3, capacity: 3 },
        { zone: 'Front Right', occupancyPct: 100, avgEngagement: 82, activeTracks: 3, capacity: 3 },
        { zone: 'Mid Left', occupancyPct: 100, avgEngagement: 76, activeTracks: 3, capacity: 3 },
        { zone: 'Mid Right', occupancyPct: 100, avgEngagement: 78, activeTracks: 3, capacity: 3 },
        { zone: 'Rear Left', occupancyPct: 50, avgEngagement: 61, activeTracks: 1, capacity: 2 },
        { zone: 'Rear Right', occupancyPct: 100, avgEngagement: 66, activeTracks: 2, capacity: 2 },
      ],
      attendance: buildAttendance(roster, s1Dur, [
        0.96, 0.94, 0.98, 0.91, 0.88, 0.92, 0.84, 0.86, 0.89, 0.95, 0.58, 0.82, 0.52, 0.0, 0.79, 0.81,
      ]),
      insights: [
        {
          id: 'ins-starter-01',
          sessionId: s1Id,
          source: 'local-rule-engine',
          generatedAt: '2026-12-28T10:55:00.000Z',
          summary:
            'CS 401 averaged 74 composite engagement with 84% weighted attendance (13 present, 2 partial, 1 absent). Engagement dipped sharply between minutes 25–29 before recovering to its peak of 84 at minute 42 during the live Q&A block.',
          attentionHighlights: [
            {
              window: '25m–29m',
              signal: 'Audio & Interaction Dip',
              observation: 'Audio participation dropped to 46 and interaction cadence eased to 40 during dense derivation slides.',
            },
            {
              window: '42m',
              signal: 'Synchronized Peak',
              observation: 'Visual stability (88) and audio participation (82) converged during the collaborative architecture critique.',
            },
          ],
          recommendations: [
            {
              title: 'Place a 2-minute check-in before minute 25',
              action: 'Pause after the mathematical overview to run a short anonymous poll before moving to optimization trade-offs.',
              rationale: 'Breaking passive delivery before minute 25 prevents the multi-minute acoustic dip observed mid-lecture.',
              targetWindow: 'Minute 22–24',
              priority: 'High',
              metricEvidence: 'Composite engagement dropped 29 points from minute 13 (81) to minute 29 (52).',
            },
            {
              title: 'Increase rear-row sightline engagement',
              action: 'Direct one table prompt toward Rear Left and Rear Right zones during the first transition.',
              rationale: 'Rear seating zones trailed Front Left by up to 24 engagement points.',
              targetWindow: 'Minute 18–20',
              priority: 'Medium',
              metricEvidence: 'Rear Left averaged 61 vs Front Left 85.',
            },
          ],
          equityAndPrivacyNote:
            'Sample starter analysis derived purely from aggregate room proxies. Presence duration and audio energy do not represent individual comprehension or quiet engagement.',
          evaluation: {
            relevance: 5,
            consistency: 4,
            usefulness: 4,
            note: 'Matched the exact drop observed while walking through matrix proofs without live examples.',
            evaluatedAt: '2026-12-28T11:10:00.000Z',
          },
        },
      ],
    },
    {
      id: s2Id,
      sessionCode: 'CS401-W08-B',
      courseCode: 'CS 401',
      courseTitle: 'Multimodal Systems Lab',
      topic: 'Audio Spectrogram Features & Voice Activity Detection',
      dateISO: '2026-12-24T10:00:00.000Z',
      durationSeconds: s2Dur,
      sensingMode: 'simulation',
      isSampleData: true,
      thresholds: { ...DEFAULT_THRESHOLDS },
      weights: { ...DEFAULT_WEIGHTS },
      speechRatioPct: 75,
      silenceBlocks: 4,
      peakWindow: '36m',
      dipWindow: '23m',
      timeline: s2Timeline,
      zoneOccupancy: [
        { zone: 'Front Left', occupancyPct: 100, avgEngagement: 79, activeTracks: 3, capacity: 3 },
        { zone: 'Front Right', occupancyPct: 100, avgEngagement: 77, activeTracks: 3, capacity: 3 },
        { zone: 'Mid Left', occupancyPct: 67, avgEngagement: 69, activeTracks: 2, capacity: 3 },
        { zone: 'Mid Right', occupancyPct: 100, avgEngagement: 72, activeTracks: 3, capacity: 3 },
        { zone: 'Rear Left', occupancyPct: 100, avgEngagement: 64, activeTracks: 2, capacity: 2 },
        { zone: 'Rear Right', occupancyPct: 50, avgEngagement: 60, activeTracks: 1, capacity: 2 },
      ],
      attendance: buildAttendance(roster, s2Dur, [
        0.92, 0.9, 0.89, 0.87, 0.94, 0.85, 0.62, 0.0, 0.84, 0.91, 0.82, 0.78, 0.76, 0.45, 0.0, 0.8,
      ]),
      insights: [],
    },
    {
      id: s3Id,
      sessionCode: 'CS401-W08-A',
      courseCode: 'CS 401',
      courseTitle: 'Multimodal Systems Lab',
      topic: 'AI Ethics, Consent Frameworks & Local-First Design',
      dateISO: '2026-12-21T10:00:00.000Z',
      durationSeconds: s3Dur,
      sensingMode: 'simulation',
      isSampleData: true,
      thresholds: { ...DEFAULT_THRESHOLDS },
      weights: { ...DEFAULT_WEIGHTS },
      speechRatioPct: 58,
      silenceBlocks: 1,
      peakWindow: '18m',
      dipWindow: '36m',
      timeline: s3Timeline,
      zoneOccupancy: [
        { zone: 'Front Left', occupancyPct: 100, avgEngagement: 88, activeTracks: 3, capacity: 3 },
        { zone: 'Front Right', occupancyPct: 100, avgEngagement: 86, activeTracks: 3, capacity: 3 },
        { zone: 'Mid Left', occupancyPct: 100, avgEngagement: 84, activeTracks: 3, capacity: 3 },
        { zone: 'Mid Right', occupancyPct: 100, avgEngagement: 85, activeTracks: 3, capacity: 3 },
        { zone: 'Rear Left', occupancyPct: 100, avgEngagement: 77, activeTracks: 2, capacity: 2 },
        { zone: 'Rear Right', occupancyPct: 100, avgEngagement: 75, activeTracks: 2, capacity: 2 },
      ],
      attendance: buildAttendance(roster, s3Dur, [
        0.98, 0.97, 0.95, 0.96, 0.93, 0.94, 0.9, 0.88, 0.91, 0.96, 0.87, 0.89, 0.81, 0.84, 0.78, 0.86,
      ]),
      insights: [],
    },
  ];
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function migrateDisplayName(name: string): string {
  return LEGACY_STARTER_NAME_MAP[name] ?? name;
}

export function loadRoster(): StudentRecord[] {
  const data = readJson<StudentRecord[] | null>(STORAGE_KEY_ROSTER, null);
  if (!Array.isArray(data) || data.length === 0) return DEFAULT_ROSTER;
  let changed = false;
  const migrated = data.map((s) => {
    const nextName = migrateDisplayName(s.displayName);
    if (nextName !== s.displayName) {
      changed = true;
      return { ...s, displayName: nextName };
    }
    return s;
  });
  if (changed) saveRoster(migrated);
  return migrated;
}

export function saveRoster(roster: StudentRecord[]) {
  window.localStorage.setItem(STORAGE_KEY_ROSTER, JSON.stringify(roster));
}

export function loadSessions(roster: StudentRecord[]): ClassroomSession[] {
  const data = readJson<ClassroomSession[] | null>(STORAGE_KEY_SESSIONS, null);
  if (Array.isArray(data)) {
    let changed = false;
    const migrated = data.map((session) => ({
      ...session,
      attendance: session.attendance.map((entry) => {
        const nextName = migrateDisplayName(entry.displayName);
        if (nextName !== entry.displayName) {
          changed = true;
          return { ...entry, displayName: nextName };
        }
        return entry;
      }),
    }));
    if (changed) saveSessions(migrated);
    return migrated;
  }
  const starter = createStarterSessions(roster);
  saveSessions(starter);
  return starter;
}

export function saveSessions(sessions: ClassroomSession[]) {
  window.localStorage.setItem(STORAGE_KEY_SESSIONS, JSON.stringify(sessions));
}

export function loadWeights(): MultimodalWeights {
  return readJson<MultimodalWeights>(STORAGE_KEY_WEIGHTS, DEFAULT_WEIGHTS);
}

export function saveWeights(weights: MultimodalWeights) {
  window.localStorage.setItem(STORAGE_KEY_WEIGHTS, JSON.stringify(weights));
}

export function loadThresholds(): AttendanceThresholds {
  return readJson<AttendanceThresholds>(STORAGE_KEY_THRESHOLDS, DEFAULT_THRESHOLDS);
}

export function saveThresholds(thresholds: AttendanceThresholds) {
  window.localStorage.setItem(STORAGE_KEY_THRESHOLDS, JSON.stringify(thresholds));
}

export function loadMaskNames(): boolean {
  return readJson<boolean>(STORAGE_KEY_MASKED, false);
}

export function saveMaskNames(masked: boolean) {
  window.localStorage.setItem(STORAGE_KEY_MASKED, JSON.stringify(masked));
}

export function clearAllLocalData() {
  window.localStorage.removeItem(STORAGE_KEY_SESSIONS);
  window.localStorage.removeItem(STORAGE_KEY_ROSTER);
  window.localStorage.removeItem(STORAGE_KEY_WEIGHTS);
  window.localStorage.removeItem(STORAGE_KEY_THRESHOLDS);
  window.localStorage.removeItem(STORAGE_KEY_MASKED);
}

export function estimateStorageBytes(): number {
  let total = 0;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('classpulse.')) {
        total += (window.localStorage.getItem(k)?.length ?? 0) * 2;
      }
    }
  } catch {
    return 0;
  }
  return total;
}

export function exportAttendanceCsv(session: ClassroomSession, maskNames: boolean) {
  const header = ['Session Code', 'Anonymous ID', 'Name', 'Track ID', 'Zone', 'Dwell Seconds', 'Presence %', 'Status', 'Override'];
  const rows = session.attendance.map((a) => [
    session.sessionCode,
    a.anonymousCode,
    maskNames ? '[Masked]' : a.displayName,
    a.trackId ?? 'None',
    a.seatZone,
    String(a.dwellSeconds),
    `${a.presencePct}%`,
    a.status,
    a.manualOverride ? 'Manual' : 'Auto',
  ]);
  const csv = [header, ...rows]
    .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${session.sessionCode}-attendance.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function exportSessionsJson(sessions: ClassroomSession[]) {
  const blob = new Blob([JSON.stringify(sessions, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `classpulse-local-archive-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
