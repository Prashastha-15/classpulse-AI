export type NavTab = 'overview' | 'live' | 'attendance' | 'insights' | 'privacy';

export type AttendanceStatus = 'Present' | 'Partial' | 'Absent';

export type PrivacyDisplayMode = 'silhouette' | 'wireframe' | 'blurred';

export type SensingMode = 'simulation' | 'camera';

export interface AttendanceThresholds {
  presentPct: number;
  partialPct: number;
  graceMinutes: number;
}

export interface MultimodalWeights {
  visual: number;
  audio: number;
  interaction: number;
}

export interface StudentRecord {
  id: string;
  anonymousCode: string;
  displayName: string;
  trackSlot: number | null; // 1..24 mapped anonymous track ID
  seatZone: string;
}

export interface AttendanceEntry {
  studentId: string;
  anonymousCode: string;
  displayName: string;
  trackId: string | null;
  seatZone: string;
  dwellSeconds: number;
  totalSessionSeconds: number;
  presencePct: number;
  lastSeenLabel: string;
  status: AttendanceStatus;
  manualOverride?: AttendanceStatus;
}

export interface TimelinePoint {
  minuteLabel: string;
  timestampSec: number;
  visualScore: number;
  audioScore: number;
  interactionScore: number;
  compositeScore: number;
  detectedCount: number;
  speechActive: boolean;
  rmsLevel: number;
}

export interface ZoneMetric {
  zone: string;
  occupancyPct: number;
  avgEngagement: number;
  activeTracks: number;
  capacity: number;
}

export interface InsightHighlight {
  window: string;
  signal: string;
  observation: string;
}

export interface InsightRecommendation {
  title: string;
  action: string;
  rationale: string;
  targetWindow: string;
  priority: 'High' | 'Medium' | 'Low';
  metricEvidence: string;
}

export interface InsightEvaluation {
  relevance: number; // 1-5
  consistency: number; // 1-5
  usefulness: number; // 1-5
  note: string;
  evaluatedAt: string;
}

export interface InsightReport {
  id: string;
  sessionId: string;
  source: 'gemini-helium' | 'local-rule-engine';
  generatedAt: string;
  summary: string;
  attentionHighlights: InsightHighlight[];
  recommendations: InsightRecommendation[];
  equityAndPrivacyNote: string;
  evaluation?: InsightEvaluation;
}

export interface ClassroomSession {
  id: string;
  sessionCode: string;
  courseCode: string;
  courseTitle: string;
  topic: string;
  dateISO: string;
  durationSeconds: number;
  sensingMode: SensingMode;
  isSampleData?: boolean;
  thresholds: AttendanceThresholds;
  weights: MultimodalWeights;
  speechRatioPct: number;
  silenceBlocks: number;
  peakWindow: string;
  dipWindow: string;
  timeline: TimelinePoint[];
  zoneOccupancy: ZoneMetric[];
  attendance: AttendanceEntry[];
  insights: InsightReport[];
}

export interface AnonymizedTelemetryPayload {
  sessionCode: string;
  courseCode: string;
  topic: string;
  durationMinutes: number;
  enrolledCount: number;
  presentCount: number;
  partialCount: number;
  absentCount: number;
  attendanceRatePct: number;
  avgEngagement: number;
  avgVisualStability: number;
  avgAudioParticipation: number;
  avgInteractionCadence: number;
  speechRatioPct: number;
  silenceBlocks: number;
  peakWindow: string;
  dipWindow: string;
  weights: MultimodalWeights;
  timeline: Array<{
    minuteLabel: string;
    compositeScore: number;
    visualScore: number;
    audioScore: number;
    interactionScore: number;
    detectedCount: number;
  }>;
  zoneOccupancy: Array<{
    zone: string;
    occupancyPct: number;
    avgEngagement: number;
  }>;
}

export interface AgentChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: string;
  createdAt: string;
}
