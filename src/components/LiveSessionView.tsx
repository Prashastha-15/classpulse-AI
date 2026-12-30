import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Pause, Play, Radio, Save } from 'lucide-react';
import type {
  AttendanceEntry,
  AttendanceThresholds,
  ClassroomSession,
  MultimodalWeights,
  PrivacyDisplayMode,
  SensingMode,
  StudentRecord,
  TimelinePoint,
  ZoneMetric,
} from '../types/classroom';
import { computeCompositeScore, deriveAttendanceStatus, formatDuration } from '../lib/analysis';
import {
  CLASSROOM_ZONES,
  computeGridMotionMetrics,
  createInitialSimulatedSeats,
  extractAudioMetrics,
  type AudioFrameMetrics,
  type SimulatedSeat,
  type VisionFrameMetrics,
} from '../lib/sensing';
import { AudioSpectrumMeter } from './charts/AudioSpectrumMeter';

interface Props {
  roster: StudentRecord[];
  weights: MultimodalWeights;
  thresholds: AttendanceThresholds;
  isLiveRunning: boolean;
  onLiveStatusChange: (running: boolean) => void;
  onSaveSession: (session: ClassroomSession) => void;
}

type SimScenario = 'lecture' | 'discussion' | 'fatigue';

export function LiveSessionView({
  roster,
  weights,
  thresholds,
  isLiveRunning,
  onLiveStatusChange,
  onSaveSession,
}: Props) {
  const [mode, setMode] = useState<SensingMode>('simulation');
  const [privacyMode, setPrivacyMode] = useState<PrivacyDisplayMode>('silhouette');
  const [courseCode, setCourseCode] = useState('CS 401');
  const [topic, setTopic] = useState('Multimodal Signal Fusion & Edge Ethics');
  const [scenario, setScenario] = useState<SimScenario>('lecture');
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);

  const [seats, setSeats] = useState<SimulatedSeat[]>(() => createInitialSimulatedSeats(roster));
  const [timeline, setTimeline] = useState<TimelinePoint[]>([]);
  const [audioMetrics, setAudioMetrics] = useState<AudioFrameMetrics>({
    rms: 0.14,
    speechBandRatio: 0.58,
    speechActive: false,
    spectrumBars: new Array<number>(16).fill(0.1),
  });
  const [visionMetrics, setVisionMetrics] = useState<VisionFrameMetrics>({
    detectedCount: 15,
    motionIndex: 18,
    visualStability: 84,
    zones: CLASSROOM_ZONES.map((z) => ({ zone: z, motionEnergy: 18, presenceDetected: true })),
    boxes: [],
    detectorMethod: 'optical-grid-motion',
  });
  const [speechSamples, setSpeechSamples] = useState({ total: 0, active: 0, silenceBlocks: 0 });
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const analysisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevPixelsRef = useRef<Uint8ClampedArray | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const timeDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const freqDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const silenceStreakRef = useRef(0);
  const zoneScoreSumRef = useRef<Record<string, { sum: number; count: number }>>({});
  const seatsRef = useRef<SimulatedSeat[]>(seats);
  const audioRef = useRef<AudioFrameMetrics>(audioMetrics);
  const visionRef = useRef<VisionFrameMetrics>(visionMetrics);
  const elapsedRef = useRef(0);

  seatsRef.current = seats;
  audioRef.current = audioMetrics;
  visionRef.current = visionMetrics;
  elapsedRef.current = elapsedSec;

  const stopMediaDevices = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    prevPixelsRef.current = null;
    setCameraReady(false);
  }, []);

  useEffect(() => {
    return () => {
      stopMediaDevices();
      onLiveStatusChange(false);
    };
  }, [stopMediaDevices, onLiveStatusChange]);

  const startCameraDevices = useCallback(async () => {
    setDeviceError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setDeviceError('Browser media devices API is unavailable here. Use the simulated classroom feed instead.');
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 360 }, facingMode: 'user' },
        audio: true,
      });
      mediaStreamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const audioCtx = new AudioContext();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      audioCtxRef.current = audioCtx;
      analyserRef.current = analyser;
      timeDataRef.current = new Uint8Array(analyser.fftSize) as Uint8Array<ArrayBuffer>;
      freqDataRef.current = new Uint8Array(analyser.frequencyBinCount) as Uint8Array<ArrayBuffer>;

      setCameraReady(true);
      return true;
    } catch {
      setDeviceError(
        'Camera or microphone permission was declined or unavailable. Switch to the simulated classroom feed to explore all analytics.'
      );
      return false;
    }
  }, []);

  // Real camera + Web Audio processing loop
  useEffect(() => {
    if (mode !== 'camera' || !cameraReady) return;
    let rafId = 0;
    let lastVisionTick = 0;

    const loop = (now: number) => {
      const video = videoRef.current;
      const displayCanvas = displayCanvasRef.current;
      const analysisCanvas = analysisCanvasRef.current;

      if (analyserRef.current && audioCtxRef.current && timeDataRef.current && freqDataRef.current) {
        const metrics = extractAudioMetrics(
          analyserRef.current,
          audioCtxRef.current.sampleRate,
          timeDataRef.current,
          freqDataRef.current
        );
        setAudioMetrics(metrics);
      }

      if (video && video.readyState >= 2 && analysisCanvas && displayCanvas && now - lastVisionTick > 140) {
        lastVisionTick = now;
        const aW = 160;
        const aH = 90;
        analysisCanvas.width = aW;
        analysisCanvas.height = aH;
        const aCtx = analysisCanvas.getContext('2d', { willReadFrequently: true });
        const dCtx = displayCanvas.getContext('2d');

        if (aCtx && dCtx) {
          aCtx.drawImage(video, 0, 0, aW, aH);
          const frame = aCtx.getImageData(0, 0, aW, aH);
          const vision = computeGridMotionMetrics(frame.data, prevPixelsRef.current, aW, aH);
          prevPixelsRef.current = new Uint8ClampedArray(frame.data);
          setVisionMetrics(vision);

          // Draw privacy-preserving view to display canvas
          const dW = displayCanvas.width;
          const dH = displayCanvas.height;
          dCtx.clearRect(0, 0, dW, dH);

          if (privacyMode === 'blurred') {
            dCtx.save();
            dCtx.filter = 'blur(18px) grayscale(0.4)';
            dCtx.drawImage(video, 0, 0, dW, dH);
            dCtx.restore();
            dCtx.fillStyle = 'rgba(15, 23, 42, 0.28)';
            dCtx.fillRect(0, 0, dW, dH);
          } else {
            dCtx.fillStyle = privacyMode === 'silhouette' ? '#0F172A' : '#F8FAFC';
            dCtx.fillRect(0, 0, dW, dH);
            // Draw subtle 3x2 zone grid
            dCtx.strokeStyle = privacyMode === 'silhouette' ? 'rgba(148,163,184,0.2)' : '#CBD5E1';
            dCtx.lineWidth = 1;
            dCtx.beginPath();
            dCtx.moveTo(dW / 2, 0);
            dCtx.lineTo(dW / 2, dH);
            dCtx.moveTo(0, dH / 3);
            dCtx.lineTo(dW, dH / 3);
            dCtx.moveTo(0, (dH * 2) / 3);
            dCtx.lineTo(dW, (dH * 2) / 3);
            dCtx.stroke();
          }

          // Render anonymized occupancy boxes
          for (const box of vision.boxes) {
            const x = box.x * dW;
            const y = box.y * dH;
            const w = box.w * dW;
            const h = box.h * dH;
            dCtx.fillStyle =
              privacyMode === 'wireframe'
                ? box.active
                  ? 'rgba(29, 78, 216, 0.08)'
                  : 'rgba(100, 116, 139, 0.06)'
                : box.active
                  ? 'rgba(59, 130, 246, 0.22)'
                  : 'rgba(148, 163, 184, 0.14)';
            dCtx.strokeStyle = box.active ? '#2563EB' : '#64748B';
            dCtx.lineWidth = 1.5;
            dCtx.fillRect(x, y, w, h);
            dCtx.strokeRect(x, y, w, h);

            dCtx.fillStyle = privacyMode === 'wireframe' ? '#0F172A' : '#F8FAFC';
            dCtx.font = '500 12px "IBM Plex Mono", monospace';
            dCtx.fillText(box.label, x + 8, y + 20);
          }

          if (vision.boxes.length === 0) {
            dCtx.fillStyle = privacyMode === 'wireframe' ? '#64748B' : '#94A3B8';
            dCtx.font = '500 13px "DM Sans", sans-serif';
            dCtx.textAlign = 'center';
            dCtx.fillText('On-device sensing active — move within frame to trigger zone energy', dW / 2, dH / 2);
            dCtx.textAlign = 'left';
          }
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [mode, cameraReady, privacyMode]);

  // 1-second session recording & simulation tick
  useEffect(() => {
    if (!isLiveRunning || isPaused) return;

    const timer = window.setInterval(() => {
      const nextSec = elapsedRef.current + 1;
      setElapsedSec(nextSec);

      let visualScore = 76;
      let audioScore = 64;
      let interactionScore = 60;
      let detectedCount = 0;
      let speechActive = false;
      let rmsVal = 0.2;

      if (mode === 'simulation') {
        const scenarioProfile =
          scenario === 'discussion'
            ? { baseVis: 86, baseAud: 78, baseInt: 82, speechProb: 0.78, rmsBase: 0.42 }
            : scenario === 'fatigue'
              ? { baseVis: 64, baseAud: 44, baseInt: 38, speechProb: 0.34, rmsBase: 0.14 }
              : { baseVis: 80, baseAud: 66, baseInt: 60, speechProb: 0.62, rmsBase: 0.28 };

        const wave = Math.sin(nextSec * 0.45) * 6 + Math.cos(nextSec * 0.23) * 4;
        speechActive = (nextSec % 5 !== 0) && ((nextSec * 7) % 100) / 100 < scenarioProfile.speechProb;
        rmsVal = Math.max(0.05, Math.min(0.95, scenarioProfile.rmsBase + (speechActive ? 0.18 : -0.06) + Math.sin(nextSec) * 0.05));
        const ratio = speechActive ? 0.66 + Math.sin(nextSec * 0.3) * 0.1 : 0.32 + Math.cos(nextSec * 0.2) * 0.08;
        const bars = Array.from({ length: 16 }, (_, idx) => {
          const shape = Math.exp(-Math.pow((idx - 6) / 4.2, 2));
          const jitter = 0.65 + 0.35 * Math.sin(nextSec * 1.7 + idx * 0.9);
          return Math.max(0.06, Math.min(1, rmsVal * (0.4 + shape * 1.4) * jitter));
        });

        setAudioMetrics({
          rms: rmsVal,
          speechBandRatio: Math.max(0.1, Math.min(0.95, ratio)),
          speechActive,
          spectrumBars: bars,
        });

        // Advance simulated seat dwell & speaking states
        setSeats((prev) =>
          prev.map((seat, idx) => {
            if (!seat.present) return { ...seat, speaking: false, attentive: 0 };
            const att = Math.max(
              0.3,
              Math.min(0.98, (scenarioProfile.baseVis + wave + ((idx % 5) - 2) * 3) / 100)
            );
            const speaking =
              speechActive &&
              ((nextSec + idx * 3) % (scenario === 'discussion' ? 7 : 15) === 0);
            return {
              ...seat,
              attentive: att,
              speaking,
              dwellSeconds: seat.dwellSeconds + 1,
              lastPulse: nextSec,
            };
          })
        );

        const activeSeats = seatsRef.current.filter((s) => s.present);
        detectedCount = activeSeats.length;
        visualScore = Math.max(35, Math.min(96, Math.round(scenarioProfile.baseVis + wave)));
        audioScore = Math.max(25, Math.min(96, Math.round(scenarioProfile.baseAud + (speechActive ? 7 : -9) + wave * 0.5)));
        interactionScore = Math.max(20, Math.min(96, Math.round(scenarioProfile.baseInt + wave * 0.7)));
        setVisionMetrics({
          detectedCount,
          motionIndex: Math.max(5, Math.min(60, Math.round(18 + wave))),
          visualStability: visualScore,
          zones: CLASSROOM_ZONES.map((zone) => {
            const zSeats = seatsRef.current.filter((s) => s.zone === zone && s.present);
            return {
              zone,
              motionEnergy: zSeats.length > 0 ? Math.max(10, Math.min(80, Math.round(20 + wave))) : 0,
              presenceDetected: zSeats.length > 0,
            };
          }),
          boxes: [],
          detectorMethod: 'optical-grid-motion',
        });
      } else {
        // Real camera + Web Audio metrics
        const v = visionRef.current;
        const a = audioRef.current;
        detectedCount = v.detectedCount;
        visualScore = v.visualStability;
        rmsVal = a.rms;
        speechActive = a.speechActive;
        audioScore = Math.max(20, Math.min(98, Math.round(a.rms * 115 + (a.speechActive ? 18 : 0))));
        interactionScore = Math.max(20, Math.min(95, Math.round((visualScore * 0.45 + audioScore * 0.55))));

        // Update dwell counters for camera zones mapped to seats
        setSeats((prev) =>
          prev.map((seat) => {
            const zoneHit = v.zones.find((z) => z.zone === seat.zone);
            const active = Boolean(zoneHit?.presenceDetected);
            return {
              ...seat,
              present: active,
              attentive: active ? visualScore / 100 : 0,
              dwellSeconds: active ? seat.dwellSeconds + 1 : seat.dwellSeconds,
              lastPulse: active ? nextSec : seat.lastPulse,
            };
          })
        );
      }

      // Track speech ratio & extended silence blocks
      if (speechActive) {
        silenceStreakRef.current = 0;
        setSpeechSamples((s) => ({ ...s, total: s.total + 1, active: s.active + 1 }));
      } else {
        silenceStreakRef.current += 1;
        const newBlock = silenceStreakRef.current === 8 ? 1 : 0;
        setSpeechSamples((s) => ({
          total: s.total + 1,
          active: s.active,
          silenceBlocks: s.silenceBlocks + newBlock,
        }));
      }

      // Accumulate zone engagement sums
      for (const z of CLASSROOM_ZONES) {
        const zActive = seatsRef.current.filter((s) => s.zone === z && s.present);
        const zAvg =
          zActive.length > 0
            ? Math.round(
                (zActive.reduce((acc, s) => acc + s.attentive * 100, 0) / zActive.length) * 0.6 +
                  audioScore * 0.4
              )
            : 0;
        const prev = zoneScoreSumRef.current[z] ?? { sum: 0, count: 0 };
        zoneScoreSumRef.current[z] = { sum: prev.sum + zAvg, count: prev.count + 1 };
      }

      // Append timeline sample every 2 seconds (or first tick)
      if (nextSec === 1 || nextSec % 2 === 0) {
        const compositeScore = computeCompositeScore(visualScore, audioScore, interactionScore, weights);
        const label =
          nextSec < 60
            ? `${nextSec}s`
            : `${Math.floor(nextSec / 60)}m${String(nextSec % 60).padStart(2, '0')}s`;

        setTimeline((prev) => {
          const point: TimelinePoint = {
            minuteLabel: label,
            timestampSec: nextSec,
            visualScore,
            audioScore,
            interactionScore,
            compositeScore,
            detectedCount,
            speechActive,
            rmsLevel: Number(rmsVal.toFixed(2)),
          };
          return [...prev.slice(-59), point];
        });
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isLiveRunning, isPaused, mode, scenario, weights]);

  const handleToggleMode = async (nextMode: SensingMode) => {
    if (nextMode === mode) return;
    setDeviceError(null);
    if (nextMode === 'camera') {
      setMode('camera');
      await startCameraDevices();
    } else {
      stopMediaDevices();
      setMode('simulation');
      setSeats(createInitialSimulatedSeats(roster));
    }
  };

  const handleStart = async () => {
    setSaveMessage(null);
    if (mode === 'camera' && !cameraReady) {
      const ok = await startCameraDevices();
      if (!ok) return;
    }
    if (elapsedSec === 0) {
      setSeats(createInitialSimulatedSeats(roster));
      setTimeline([]);
      setSpeechSamples({ total: 0, active: 0, silenceBlocks: 0 });
      zoneScoreSumRef.current = {};
      silenceStreakRef.current = 0;
    }
    setIsPaused(false);
    onLiveStatusChange(true);
  };

  const handleSaveSession = () => {
    const duration = Math.max(10, elapsedSec);
    const finalTimeline = timeline.length > 0 ? timeline : [];
    const speechRatioPct =
      speechSamples.total > 0 ? Math.round((speechSamples.active / speechSamples.total) * 100) : 0;

    let peak = finalTimeline[0];
    let dip = finalTimeline[0];
    for (const pt of finalTimeline) {
      if (!peak || pt.compositeScore > peak.compositeScore) peak = pt;
      if (!dip || pt.compositeScore < dip.compositeScore) dip = pt;
    }

    const attendance: AttendanceEntry[] = roster.map((student, idx) => {
      const seat = seats.find((s) => s.anonymousCode === student.anonymousCode);
      const dwell = Math.min(duration, seat?.dwellSeconds ?? 0);
      const presencePct = Math.round((dwell / duration) * 100);
      const status = deriveAttendanceStatus(dwell, duration, thresholds);
      return {
        studentId: student.id,
        anonymousCode: student.anonymousCode,
        displayName: student.displayName,
        trackId: dwell > 0 ? `T-${String(idx + 1).padStart(2, '0')}` : null,
        seatZone: student.seatZone,
        dwellSeconds: dwell,
        totalSessionSeconds: duration,
        presencePct,
        lastSeenLabel: dwell > 0 ? `${Math.floor(dwell / 60)}m ${dwell % 60}s dwell` : 'Not detected',
        status,
      };
    });

    const zoneOccupancy: ZoneMetric[] = CLASSROOM_ZONES.map((zone) => {
      const capacity = roster.filter((s) => s.seatZone === zone).length || 2;
      const activeTracks = seats.filter((s) => s.zone === zone && s.present).length;
      const acc = zoneScoreSumRef.current[zone];
      const avgEngagement = acc && acc.count > 0 ? Math.round(acc.sum / acc.count) : 0;
      return {
        zone,
        occupancyPct: Math.min(100, Math.round((activeTracks / capacity) * 100)),
        avgEngagement,
        activeTracks,
        capacity,
      };
    });

    const sessionCode = `${courseCode.replace(/\s+/g, '')}-${new Date()
      .toISOString()
      .slice(5, 10)
      .replace('-', '')}-${String(Math.floor(Math.random() * 90 + 10))}`;

    const session: ClassroomSession = {
      id: `ses-${Date.now()}`,
      sessionCode,
      courseCode: courseCode.trim() || 'COURSE',
      courseTitle: 'Live Classroom Session',
      topic: topic.trim() || 'Recorded Session',
      dateISO: new Date().toISOString(),
      durationSeconds: duration,
      sensingMode: mode,
      thresholds: { ...thresholds },
      weights: { ...weights },
      speechRatioPct,
      silenceBlocks: speechSamples.silenceBlocks,
      peakWindow: peak?.minuteLabel ?? '0s',
      dipWindow: dip?.minuteLabel ?? '0s',
      timeline: finalTimeline,
      zoneOccupancy,
      attendance,
      insights: [],
    };

    onLiveStatusChange(false);
    setIsPaused(false);
    setElapsedSec(0);
    setSaveMessage(`Saved session ${sessionCode} locally.`);
    onSaveSession(session);
  };

  const toggleSeatPresence = (slot: number) => {
    setSeats((prev) =>
      prev.map((s) => (s.slot === slot ? { ...s, present: !s.present, speaking: false } : s))
    );
  };

  const liveComposite =
    timeline.length > 0
      ? timeline[timeline.length - 1].compositeScore
      : computeCompositeScore(
          visionMetrics.visualStability,
          Math.round(audioMetrics.rms * 115),
          60,
          weights
        );

  return (
    <div className="space-y-6">
      {/* Header & mode switch */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <div className="text-xs text-ink-muted">
            On-device processing · Zero video or audio leaves this browser
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
            Live multimodal sensing studio
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 bg-subtle border border-hairline rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => handleToggleMode('simulation')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'simulation'
                ? 'bg-surface text-ink border border-hairline'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Simulated classroom feed
          </button>
          <button
            type="button"
            onClick={() => handleToggleMode('camera')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'camera'
                ? 'bg-surface text-ink border border-hairline'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Live camera & audio
          </button>
        </div>
      </div>

      {deviceError && (
        <div className="px-4 py-3 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
          {deviceError}
        </div>
      )}

      {saveMessage && (
        <div className="px-4 py-3 text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg">
          {saveMessage}
        </div>
      )}

      {/* Session config & recording bar */}
      <div className="bg-surface border border-hairline rounded-xl p-4 flex flex-col lg:flex-row lg:items-center gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
          <input
            type="text"
            value={courseCode}
            onChange={(e) => setCourseCode(e.target.value)}
            placeholder="Course code"
            aria-label="Course code"
            className="h-9 px-3 text-sm bg-canvas border border-hairline rounded-lg text-ink"
          />
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Lecture topic"
            aria-label="Lecture topic"
            className="h-9 px-3 text-sm bg-canvas border border-hairline rounded-lg text-ink sm:col-span-2"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isLiveRunning ? (
            <button
              type="button"
              onClick={handleStart}
              className="h-9 px-4 inline-flex items-center gap-2 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              Start recording
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setIsPaused((p) => !p)}
                className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-ink bg-subtle hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                {isPaused ? 'Resume' : 'Pause'}
              </button>
              <button
                type="button"
                onClick={handleSaveSession}
                className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-ink hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                Stop & save session
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main viewport grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Left: Privacy visual monitor */}
        <section className="xl:col-span-8 bg-surface border border-hairline rounded-xl p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-ink-secondary">
              {isLiveRunning && !isPaused ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                  <Radio className="w-3.5 h-3.5" />
                  Recording {formatDuration(elapsedSec)}
                </span>
              ) : (
                <span>{isPaused ? 'Session paused' : 'Preview ready'}</span>
              )}
              <span aria-hidden="true">·</span>
              <span>
                {mode === 'simulation'
                  ? 'Synthetic 16-seat hall'
                  : cameraReady
                    ? 'Optical grid motion tracker'
                    : 'Camera awaiting permission'}
              </span>
            </div>

            {mode === 'camera' ? (
              <div className="flex items-center gap-1 p-0.5 bg-subtle rounded-md border border-hairline">
                {(['silhouette', 'wireframe', 'blurred'] as PrivacyDisplayMode[]).map((pMode) => (
                  <button
                    key={pMode}
                    type="button"
                    onClick={() => setPrivacyMode(pMode)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded capitalize whitespace-nowrap transition-colors ${
                      privacyMode === pMode ? 'bg-surface text-ink' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {pMode}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-1 p-0.5 bg-subtle rounded-md border border-hairline">
                {(
                  [
                    ['lecture', 'Lecture'],
                    ['discussion', 'Discussion'],
                    ['fatigue', 'Attention dip'],
                  ] as Array<[SimScenario, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setScenario(key)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded whitespace-nowrap transition-colors ${
                      scenario === key ? 'bg-surface text-ink' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {mode === 'simulation' ? (
            <div className="flex-1 bg-canvas border border-hairline rounded-lg p-5 flex flex-col justify-between gap-4">
              <div className="text-center text-[11px] font-mono text-ink-muted pb-2 border-b border-dashed border-hairline-strong">
                Instructor podium / front display
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 my-auto">
                {seats.map((seat) => {
                  const pct = Math.round(seat.attentive * 100);
                  return (
                    <button
                      key={seat.slot}
                      type="button"
                      onClick={() => toggleSeatPresence(seat.slot)}
                      title="Click to toggle seat occupancy"
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        seat.present
                          ? seat.speaking
                            ? 'bg-cyan-50 border-cyan-600'
                            : 'bg-surface border-hairline-strong hover:border-accent'
                          : 'bg-subtle border-dashed border-hairline text-ink-muted opacity-60 hover:opacity-100'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className="font-medium text-ink">T-{String(seat.slot).padStart(2, '0')}</span>
                        <span className={seat.present ? 'text-ink-secondary tabular-nums' : 'text-ink-muted'}>
                          {seat.present ? `${pct}` : 'Off'}
                        </span>
                      </div>
                      <div className="mt-1.5 text-[11px] text-ink-muted truncate">{seat.zone}</div>
                      <div className="mt-2 h-1.5 w-full bg-subtle rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            seat.speaking ? 'bg-cyan-700' : pct >= 70 ? 'bg-accent' : 'bg-amber-600'
                          }`}
                          style={{ width: `${seat.present ? pct : 0}%` }}
                        />
                      </div>
                      <div className="mt-1.5 text-[10px] font-mono text-ink-muted tabular-nums">
                        {seat.present ? (seat.speaking ? 'Speaking' : `${seat.dwellSeconds}s dwell`) : 'Empty seat'}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted pt-2 border-t border-hairline">
                <span>Click any seat tile to simulate a student arriving or leaving.</span>
                <span className="font-mono tabular-nums">
                  {seats.filter((s) => s.present).length} / {seats.length} anonymous tracks active
                </span>
              </div>
            </div>
          ) : (
            <div className="relative flex-1 min-h-[320px] bg-slate-900 rounded-lg overflow-hidden border border-hairline flex items-center justify-center">
              <video ref={videoRef} playsInline muted className="hidden" />
              <canvas ref={analysisCanvasRef} className="hidden" />
              <canvas
                ref={displayCanvasRef}
                width={640}
                height={360}
                className="w-full h-full object-cover"
              />
              {!cameraReady && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/95 text-slate-200 p-6 text-center gap-3">
                  <CameraOff className="w-6 h-6 text-slate-400" />
                  <p className="text-sm max-w-sm">
                    Enable camera and microphone to run on-device optical zone motion and Web Audio speech-band analysis.
                  </p>
                  <button
                    type="button"
                    onClick={startCameraDevices}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg"
                  >
                    <Camera className="w-4 h-4" />
                    Enable local sensors
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right: Live telemetry rail */}
        <section className="xl:col-span-4 bg-surface border border-hairline rounded-xl p-5 flex flex-col justify-between gap-5">
          <div className="space-y-5">
            <div>
              <div className="text-xs text-ink-muted">Live composite engagement</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-4xl font-semibold font-mono tabular-nums text-ink">
                  {liveComposite}
                </span>
                <span className="text-xs text-ink-muted">/ 100</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 py-4 border-y border-hairline">
              <div>
                <div className="text-xs text-ink-muted">Active tracks</div>
                <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-ink">
                  {visionMetrics.detectedCount}
                </div>
              </div>
              <div>
                <div className="text-xs text-ink-muted">Visual stability</div>
                <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-ink">
                  {visionMetrics.visualStability}
                </div>
              </div>
              <div>
                <div className="text-xs text-ink-muted">Speech ratio</div>
                <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-ink">
                  {speechSamples.total > 0
                    ? `${Math.round((speechSamples.active / speechSamples.total) * 100)}%`
                    : '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-ink-muted">Quiet blocks</div>
                <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-ink">
                  {speechSamples.silenceBlocks}
                </div>
              </div>
            </div>

            <AudioSpectrumMeter
              bars={audioMetrics.spectrumBars}
              rms={audioMetrics.rms}
              speechBandRatio={audioMetrics.speechBandRatio}
              speechActive={audioMetrics.speechActive}
            />
          </div>

          <div className="pt-4 border-t border-hairline space-y-2 text-xs text-ink-secondary">
            <div className="font-medium text-ink">Privacy guarantee</div>
            <p className="leading-relaxed">
              Raw frames and waveforms exist only in transient RAM buffers during analysis. Saving a session stores strictly numeric dwell timers and zone aggregates in local browser storage.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
