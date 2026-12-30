import type {
  AnonymizedTelemetryPayload,
  AttendanceEntry,
  AttendanceStatus,
  AttendanceThresholds,
  ClassroomSession,
  InsightReport,
  MultimodalWeights,
  TimelinePoint,
} from '../types/classroom';

export function normalizeWeights(weights: MultimodalWeights): MultimodalWeights {
  const total = weights.visual + weights.audio + weights.interaction;
  if (total <= 0) {
    return { visual: 40, audio: 35, interaction: 25 };
  }
  return {
    visual: Math.round((weights.visual / total) * 100),
    audio: Math.round((weights.audio / total) * 100),
    interaction: Math.max(0, 100 - Math.round((weights.visual / total) * 100) - Math.round((weights.audio / total) * 100)),
  };
}

export function computeCompositeScore(
  visual: number,
  audio: number,
  interaction: number,
  weights: MultimodalWeights
): number {
  const total = weights.visual + weights.audio + weights.interaction;
  if (total <= 0) return Math.round((visual + audio + interaction) / 3);
  const raw = (visual * weights.visual + audio * weights.audio + interaction * weights.interaction) / total;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function deriveAttendanceStatus(
  dwellSeconds: number,
  totalSessionSeconds: number,
  thresholds: AttendanceThresholds
): AttendanceStatus {
  if (totalSessionSeconds <= 0) return 'Absent';
  const effectiveSeconds = Math.max(1, totalSessionSeconds - Math.min(totalSessionSeconds * 0.2, thresholds.graceMinutes * 60));
  const pct = Math.min(100, (dwellSeconds / effectiveSeconds) * 100);
  if (pct >= thresholds.presentPct) return 'Present';
  if (pct >= thresholds.partialPct) return 'Partial';
  return 'Absent';
}

export function recomputeAttendance(
  entries: AttendanceEntry[],
  thresholds: AttendanceThresholds
): AttendanceEntry[] {
  return entries.map((entry) => {
    const presencePct =
      entry.totalSessionSeconds > 0
        ? Math.min(100, Math.round((entry.dwellSeconds / entry.totalSessionSeconds) * 100))
        : 0;
    const derived = deriveAttendanceStatus(entry.dwellSeconds, entry.totalSessionSeconds, thresholds);
    return {
      ...entry,
      presencePct,
      status: entry.manualOverride ?? derived,
    };
  });
}

export function recomputeTimeline(
  timeline: TimelinePoint[],
  weights: MultimodalWeights
): TimelinePoint[] {
  return timeline.map((pt) => ({
    ...pt,
    compositeScore: computeCompositeScore(pt.visualScore, pt.audioScore, pt.interactionScore, weights),
  }));
}

export function summarizeSessionMetrics(session: ClassroomSession, weights: MultimodalWeights) {
  const weightedTimeline = recomputeTimeline(session.timeline, weights);
  const count = weightedTimeline.length;
  const avgVisual = count
    ? Math.round(weightedTimeline.reduce((acc, p) => acc + p.visualScore, 0) / count)
    : 0;
  const avgAudio = count
    ? Math.round(weightedTimeline.reduce((acc, p) => acc + p.audioScore, 0) / count)
    : 0;
  const avgInteraction = count
    ? Math.round(weightedTimeline.reduce((acc, p) => acc + p.interactionScore, 0) / count)
    : 0;
  const avgComposite = count
    ? Math.round(weightedTimeline.reduce((acc, p) => acc + p.compositeScore, 0) / count)
    : 0;

  let peakPoint = weightedTimeline[0];
  let dipPoint = weightedTimeline[0];
  for (const pt of weightedTimeline) {
    if (!peakPoint || pt.compositeScore > peakPoint.compositeScore) peakPoint = pt;
    if (!dipPoint || pt.compositeScore < dipPoint.compositeScore) dipPoint = pt;
  }

  const attendance = recomputeAttendance(session.attendance, session.thresholds);
  const presentCount = attendance.filter((a) => a.status === 'Present').length;
  const partialCount = attendance.filter((a) => a.status === 'Partial').length;
  const absentCount = attendance.filter((a) => a.status === 'Absent').length;
  const enrolledCount = attendance.length;
  const attendanceRatePct = enrolledCount
    ? Math.round(((presentCount + partialCount * 0.5) / enrolledCount) * 100)
    : 0;

  return {
    weightedTimeline,
    attendance,
    enrolledCount,
    presentCount,
    partialCount,
    absentCount,
    attendanceRatePct,
    avgVisual,
    avgAudio,
    avgInteraction,
    avgComposite,
    peakWindow: peakPoint ? peakPoint.minuteLabel : session.peakWindow,
    dipWindow: dipPoint ? dipPoint.minuteLabel : session.dipWindow,
    peakScore: peakPoint?.compositeScore ?? 0,
    dipScore: dipPoint?.compositeScore ?? 0,
  };
}

export function buildAnonymizedPayload(
  session: ClassroomSession,
  weights: MultimodalWeights
): AnonymizedTelemetryPayload {
  const m = summarizeSessionMetrics(session, weights);
  return {
    sessionCode: session.sessionCode,
    courseCode: session.courseCode,
    topic: session.topic,
    durationMinutes: Math.max(0.5, Number((session.durationSeconds / 60).toFixed(1))),
    enrolledCount: m.enrolledCount,
    presentCount: m.presentCount,
    partialCount: m.partialCount,
    absentCount: m.absentCount,
    attendanceRatePct: m.attendanceRatePct,
    avgEngagement: m.avgComposite,
    avgVisualStability: m.avgVisual,
    avgAudioParticipation: m.avgAudio,
    avgInteractionCadence: m.avgInteraction,
    speechRatioPct: Math.round(session.speechRatioPct),
    silenceBlocks: session.silenceBlocks,
    peakWindow: m.peakWindow,
    dipWindow: m.dipWindow,
    weights: normalizeWeights(weights),
    timeline: m.weightedTimeline.slice(0, 60).map((pt) => ({
      minuteLabel: pt.minuteLabel,
      compositeScore: pt.compositeScore,
      visualScore: pt.visualScore,
      audioScore: pt.audioScore,
      interactionScore: pt.interactionScore,
      detectedCount: pt.detectedCount,
    })),
    zoneOccupancy: session.zoneOccupancy.map((z) => ({
      zone: z.zone,
      occupancyPct: Math.round(z.occupancyPct),
      avgEngagement: Math.round(z.avgEngagement),
    })),
  };
}

/**
 * Deterministic offline rule-based engine.
 * Runs 100% locally in the browser with zero network calls.
 */
export function runLocalRuleBasedAnalysis(
  session: ClassroomSession,
  weights: MultimodalWeights
): InsightReport {
  const m = summarizeSessionMetrics(session, weights);
  const spread = m.peakScore - m.dipScore;
  const lowestZone = [...session.zoneOccupancy].sort((a, b) => a.avgEngagement - b.avgEngagement)[0];
  const highestZone = [...session.zoneOccupancy].sort((a, b) => b.avgEngagement - a.avgEngagement)[0];

  const recommendations: InsightReport['recommendations'] = [];

  if (spread >= 18) {
    recommendations.push({
      title: 'Insert a mid-session reset prompt',
      action: `Schedule a 2-minute think-pair-share or concept check right before ${m.dipWindow} to recover attention before the sharpest drop.`,
      rationale: 'A wide spread between peak and trough engagement usually reflects sustained passive lecture fatigue.',
      targetWindow: `Around ${m.dipWindow}`,
      priority: 'High',
      metricEvidence: `Composite engagement varied by ${spread} points (${m.peakScore} peak vs ${m.dipScore} trough).`,
    });
  } else {
    recommendations.push({
      title: 'Maintain current lecture pacing cadence',
      action: 'Preserve the existing interval between explanation blocks and interactive checks while testing one new formative poll.',
      rationale: 'Narrow variance across the session indicates steady multimodal stability.',
      targetWindow: 'Full session',
      priority: 'Low',
      metricEvidence: `Composite engagement stayed within a ${spread}-point band around ${m.avgComposite}.`,
    });
  }

  if (session.speechRatioPct > 74 || m.avgInteraction < 60) {
    recommendations.push({
      title: 'Balance instructor talk with turn-taking',
      action: 'Use open-ended prompts with a 5-second wait window every 10 minutes to raise acoustic turn-taking diversity.',
      rationale: 'High monologue ratio paired with lower interaction cadence suggests fewer student voice transitions.',
      targetWindow: 'Every 10–12 min',
      priority: 'High',
      metricEvidence: `Speech ratio was ${Math.round(session.speechRatioPct)}% with ${m.avgInteraction} interaction cadence score.`,
    });
  } else {
    recommendations.push({
      title: 'Document high-interaction segments',
      action: `Capture the activity structure used near ${m.peakWindow} as a reusable template for dense conceptual topics.`,
      rationale: 'Healthy audio participation and interaction scores correlate with active discussion.',
      targetWindow: `Around ${m.peakWindow}`,
      priority: 'Medium',
      metricEvidence: `Audio participation averaged ${m.avgAudio} and interaction cadence averaged ${m.avgInteraction}.`,
    });
  }

  if (lowestZone && highestZone && highestZone.avgEngagement - lowestZone.avgEngagement >= 12) {
    recommendations.push({
      title: 'Rebalance spatial sightlines and prompts',
      action: `Move occasionally toward ${lowestZone.zone} or direct one table check-in to that area to reduce front-to-back engagement drift.`,
      rationale: 'Noticeable variance across classroom zones can reflect visibility, acoustics, or seating distance.',
      targetWindow: 'Mid-session transitions',
      priority: 'Medium',
      metricEvidence: `${lowestZone.zone} averaged ${lowestZone.avgEngagement} vs ${highestZone.avgEngagement} in ${highestZone.zone}.`,
    });
  }

  if (m.partialCount + m.absentCount > Math.max(1, Math.round(m.enrolledCount * 0.2))) {
    recommendations.push({
      title: 'Audit late-arrival friction and grace window',
      action: `Review whether the ${session.thresholds.graceMinutes}-minute grace rule matches campus room transitions, and offer a concise 3-minute recap slide at start.`,
      rationale: 'Elevated partial/absent counts lower continuity for opening core definitions.',
      targetWindow: 'Opening 5 minutes',
      priority: 'Medium',
      metricEvidence: `${m.partialCount} partial and ${m.absentCount} absent out of ${m.enrolledCount} enrolled (${m.attendanceRatePct}% weighted rate).`,
    });
  }

  const highlights: InsightReport['attentionHighlights'] = [
    {
      window: m.peakWindow,
      signal: 'Composite Peak',
      observation: `Highest synchronized engagement reached ${m.peakScore} with visual stability averaging ${m.avgVisual}.`,
    },
    {
      window: m.dipWindow,
      signal: 'Attention Trough',
      observation: `Lowest composite window dipped to ${m.dipScore}, with ${session.silenceBlocks} extended low-audio blocks logged across the session.`,
    },
  ];

  if (lowestZone) {
    highlights.push({
      window: lowestZone.zone,
      signal: 'Zone Variance',
      observation: `${lowestZone.zone} recorded ${lowestZone.occupancyPct}% occupancy and ${lowestZone.avgEngagement} mean engagement.`,
    });
  }

  return {
    id: `ins-local-${Date.now()}`,
    sessionId: session.id,
    source: 'local-rule-engine',
    generatedAt: new Date().toISOString(),
    summary: `${session.courseCode} (${session.topic}) averaged ${m.avgComposite} composite engagement with ${m.attendanceRatePct}% weighted attendance (${m.presentCount} present, ${m.partialCount} partial, ${m.absentCount} absent). Visual stability (${m.avgVisual}) and audio participation (${m.avgAudio}) peaked near ${m.peakWindow} and eased near ${m.dipWindow}.`,
    attentionHighlights: highlights,
    recommendations,
    equityAndPrivacyNote:
      'Generated strictly offline from anonymized aggregate heuristics. Presence duration and audio energy are coarse room-level proxies and cannot measure individual mastery, quiet focus, or accessibility needs.',
  };
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatMinutesCompact(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  if (mins >= 1) return `${mins}m ${Math.floor(seconds % 60)}s`;
  return `${Math.floor(seconds)}s`;
}
