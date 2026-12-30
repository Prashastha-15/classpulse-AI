/**
 * On-device privacy-preserving sensing utilities.
 * No raw frames, facial embeddings, or audio buffers are ever stored or transmitted.
 */

export interface AudioFrameMetrics {
  rms: number; // 0..1 normalized
  speechBandRatio: number; // 0..1 energy in 300Hz-3400Hz band
  speechActive: boolean;
  spectrumBars: number[]; // 16 normalized bars 0..1 for visualization
}

export interface VisionZoneResult {
  zone: string;
  motionEnergy: number; // 0..100
  presenceDetected: boolean;
}

export interface VisionFrameMetrics {
  detectedCount: number;
  motionIndex: number; // 0..100
  visualStability: number; // 0..100
  zones: VisionZoneResult[];
  boxes: Array<{ x: number; y: number; w: number; h: number; label: string; active: boolean }>;
  detectorMethod: 'browser-face-detector' | 'optical-grid-motion';
}

export const CLASSROOM_ZONES = [
  'Front Left',
  'Front Right',
  'Mid Left',
  'Mid Right',
  'Rear Left',
  'Rear Right',
] as const;

/**
 * Computes RMS amplitude, speech-band concentration (300Hz-3400Hz),
 * and a 16-bar spectrum snapshot from a Web Audio AnalyserNode.
 */
export function extractAudioMetrics(
  analyser: AnalyserNode,
  sampleRate: number,
  timeData: Uint8Array<ArrayBuffer>,
  freqData: Uint8Array<ArrayBuffer>
): AudioFrameMetrics {
  analyser.getByteTimeDomainData(timeData);
  analyser.getByteFrequencyData(freqData);

  let sumSq = 0;
  for (let i = 0; i < timeData.length; i++) {
    const norm = (timeData[i] - 128) / 128;
    sumSq += norm * norm;
  }
  const rms = Math.min(1, Math.sqrt(sumSq / timeData.length) * 2.8);

  const binCount = freqData.length;
  const nyquist = sampleRate / 2;
  const binHz = nyquist / binCount;

  let totalEnergy = 0;
  let speechEnergy = 0;
  for (let i = 0; i < binCount; i++) {
    const hz = i * binHz;
    const val = freqData[i] / 255;
    totalEnergy += val;
    if (hz >= 300 && hz <= 3400) {
      speechEnergy += val;
    }
  }

  const speechBandRatio = totalEnergy > 0.01 ? speechEnergy / totalEnergy : 0;
  const speechActive = rms > 0.08 && speechBandRatio > 0.42;

  const bars: number[] = [];
  const barsCount = 16;
  const usableBins = Math.min(binCount, Math.floor(4200 / binHz));
  const step = Math.max(1, Math.floor(usableBins / barsCount));
  for (let b = 0; b < barsCount; b++) {
    let acc = 0;
    for (let j = 0; j < step; j++) {
      acc += freqData[Math.min(binCount - 1, b * step + j)] / 255;
    }
    bars.push(Math.min(1, acc / step));
  }

  return { rms, speechBandRatio, speechActive, spectrumBars: bars };
}

/**
 * Lightweight on-device pixel-grid frame differencing across 6 classroom zones (3x2 grid).
 * Runs completely inside memory without storing video frames.
 */
export function computeGridMotionMetrics(
  currentPixels: Uint8ClampedArray,
  prevPixels: Uint8ClampedArray | null,
  width: number,
  height: number
): VisionFrameMetrics {
  const cols = 2;
  const rows = 3;
  const zoneEnergies = new Array<number>(6).fill(0);
  const zoneCounts = new Array<number>(6).fill(0);
  const zoneLuma = new Array<number>(6).fill(0);

  let totalDiff = 0;
  let totalPixels = 0;

  // Sample every 2nd pixel for fast 60fps safety
  for (let y = 0; y < height; y += 2) {
    const r = Math.min(rows - 1, Math.floor((y / height) * rows));
    for (let x = 0; x < width; x += 2) {
      const c = Math.min(cols - 1, Math.floor((x / width) * cols));
      const zIdx = r * cols + c;
      const i = (y * width + x) * 4;
      const luma = 0.299 * currentPixels[i] + 0.587 * currentPixels[i + 1] + 0.114 * currentPixels[i + 2];
      zoneLuma[zIdx] += luma;

      if (prevPixels && prevPixels.length === currentPixels.length) {
        const prevLuma = 0.299 * prevPixels[i] + 0.587 * prevPixels[i + 1] + 0.114 * prevPixels[i + 2];
        const diff = Math.abs(luma - prevLuma);
        zoneEnergies[zIdx] += diff;
        totalDiff += diff;
      }
      zoneCounts[zIdx]++;
      totalPixels++;
    }
  }

  const avgMotion = totalPixels > 0 ? totalDiff / totalPixels : 0;
  const motionIndex = Math.min(100, Math.round(avgMotion * 3.8));
  // Optimal calm attentive motion scores highest; extreme stillness or frantic movement lowers slightly
  const stability = Math.max(25, Math.min(98, Math.round(92 - Math.abs(motionIndex - 18) * 1.15)));

  const boxes: VisionFrameMetrics['boxes'] = [];
  let detectedCount = 0;

  const zones: VisionZoneResult[] = CLASSROOM_ZONES.map((zone, idx) => {
    const count = Math.max(1, zoneCounts[idx]);
    const energy = Math.min(100, Math.round((zoneEnergies[idx] / count) * 4.2));
    const meanBrightness = zoneLuma[idx] / count;
    const presenceDetected = energy > 6 || (meanBrightness > 38 && avgMotion > 1.2);
    if (presenceDetected) {
      detectedCount++;
      const r = Math.floor(idx / 2);
      const c = idx % 2;
      boxes.push({
        x: c * 0.5 + 0.08,
        y: r * (1 / 3) + 0.05,
        w: 0.34,
        h: 0.23,
        label: `Zone 0${idx + 1}`,
        active: energy > 12,
      });
    }
    return {
      zone,
      motionEnergy: energy,
      presenceDetected,
    };
  });

  return {
    detectedCount,
    motionIndex,
    visualStability: stability,
    zones,
    boxes,
    detectorMethod: 'optical-grid-motion',
  };
}

export interface SimulatedSeat {
  slot: number;
  anonymousCode: string;
  zone: string;
  row: number;
  col: number;
  present: boolean;
  attentive: number; // 0..1
  speaking: boolean;
  dwellSeconds: number;
  lastPulse: number;
}

export function createInitialSimulatedSeats(
  roster: Array<{ anonymousCode: string; seatZone: string }>
): SimulatedSeat[] {
  const zonesByRow = [
    ['Front Left', 'Front Right'],
    ['Mid Left', 'Mid Right'],
    ['Rear Left', 'Rear Right'],
  ];
  return roster.slice(0, 16).map((student, idx) => {
    const row = Math.floor(idx / 6);
    const col = idx % 6;
    const zRow = Math.min(2, row);
    const zCol = col < 3 ? 0 : 1;
    // Start with 14/16 seated so presence logic demonstrates partial/absent cleanly
    const present = idx !== 13;
    return {
      slot: idx + 1,
      anonymousCode: student.anonymousCode,
      zone: student.seatZone || zonesByRow[zRow][zCol],
      row,
      col,
      present,
      attentive: present ? 0.65 + (idx % 4) * 0.08 : 0,
      speaking: false,
      dwellSeconds: 0,
      lastPulse: 0,
    };
  });
}
