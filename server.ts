import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

interface SanitizedTimelinePoint {
  minuteLabel: string;
  compositeScore: number;
  visualScore: number;
  audioScore: number;
  interactionScore: number;
  detectedCount: number;
}

interface SanitizedTelemetry {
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
  weights: {
    visual: number;
    audio: number;
    interaction: number;
  };
  timeline: SanitizedTimelinePoint[];
  zoneOccupancy: Array<{
    zone: string;
    occupancyPct: number;
    avgEngagement: number;
  }>;
}

function clampNumber(value: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeText(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.replace(/[<>]/g, '').trim().slice(0, maxLen);
}

function sanitizeTelemetry(raw: unknown): SanitizedTelemetry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const timelineRaw = Array.isArray(r.timeline) ? r.timeline.slice(0, 60) : [];
  const zonesRaw = Array.isArray(r.zoneOccupancy) ? r.zoneOccupancy.slice(0, 8) : [];
  const weightsRaw = (r.weights && typeof r.weights === 'object' ? r.weights : {}) as Record<string, unknown>;

  return {
    sessionCode: sanitizeText(r.sessionCode, 40, 'SES-LOCAL'),
    courseCode: sanitizeText(r.courseCode, 40, 'COURSE-01'),
    topic: sanitizeText(r.topic, 120, 'General Lecture'),
    durationMinutes: clampNumber(r.durationMinutes, 0.5, 480, 45),
    enrolledCount: Math.round(clampNumber(r.enrolledCount, 1, 500, 1)),
    presentCount: Math.round(clampNumber(r.presentCount, 0, 500, 0)),
    partialCount: Math.round(clampNumber(r.partialCount, 0, 500, 0)),
    absentCount: Math.round(clampNumber(r.absentCount, 0, 500, 0)),
    attendanceRatePct: clampNumber(r.attendanceRatePct, 0, 100, 0),
    avgEngagement: clampNumber(r.avgEngagement, 0, 100, 0),
    avgVisualStability: clampNumber(r.avgVisualStability, 0, 100, 0),
    avgAudioParticipation: clampNumber(r.avgAudioParticipation, 0, 100, 0),
    avgInteractionCadence: clampNumber(r.avgInteractionCadence, 0, 100, 0),
    speechRatioPct: clampNumber(r.speechRatioPct, 0, 100, 0),
    silenceBlocks: Math.round(clampNumber(r.silenceBlocks, 0, 500, 0)),
    peakWindow: sanitizeText(r.peakWindow, 40, 'N/A'),
    dipWindow: sanitizeText(r.dipWindow, 40, 'N/A'),
    weights: {
      visual: clampNumber(weightsRaw.visual, 0, 100, 40),
      audio: clampNumber(weightsRaw.audio, 0, 100, 35),
      interaction: clampNumber(weightsRaw.interaction, 0, 100, 25),
    },
    timeline: timelineRaw.map((pt) => {
      const p = (pt && typeof pt === 'object' ? pt : {}) as Record<string, unknown>;
      return {
        minuteLabel: sanitizeText(p.minuteLabel, 16, '0m'),
        compositeScore: clampNumber(p.compositeScore, 0, 100, 0),
        visualScore: clampNumber(p.visualScore, 0, 100, 0),
        audioScore: clampNumber(p.audioScore, 0, 100, 0),
        interactionScore: clampNumber(p.interactionScore, 0, 100, 0),
        detectedCount: Math.round(clampNumber(p.detectedCount, 0, 500, 0)),
      };
    }),
    zoneOccupancy: zonesRaw.map((z) => {
      const item = (z && typeof z === 'object' ? z : {}) as Record<string, unknown>;
      return {
        zone: sanitizeText(item.zone, 32, 'Zone'),
        occupancyPct: clampNumber(item.occupancyPct, 0, 100, 0),
        avgEngagement: clampNumber(item.avgEngagement, 0, 100, 0),
      };
    }),
  };
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return {
      status: 403,
      message: 'API key validation failed. Please verify GEMINI_API_KEY in Settings > Secrets, or run the local rule-based offline analyzer.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return {
      status: 429,
      message: 'Gemini API quota reached. Please wait briefly or switch to the local rule-based offline analyzer.',
    };
  }
  if (msg.includes('NOT_FOUND') || msg.includes('404')) {
    return {
      status: 404,
      message: 'Configured Gemini model endpoint was not found.',
    };
  }
  return {
    status: 502,
    message: 'Unable to reach Gemini API right now. You can use the local rule-based offline analyzer instead.',
  };
}

const INSIGHT_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'Concise 2-3 sentence objective executive summary of the session using only supplied aggregate metrics.',
    },
    attentionHighlights: {
      type: 'array',
      description: '2 to 4 factual observations describing engagement peaks, dips, and modality alignment.',
      items: {
        type: 'object',
        properties: {
          window: { type: 'string', description: 'Time window or zone referenced.' },
          signal: { type: 'string', description: 'Primary modality signal observed.' },
          observation: { type: 'string', description: 'Grounded observation referencing numeric values.' },
        },
        required: ['window', 'signal', 'observation'],
      },
    },
    recommendations: {
      type: 'array',
      description: '3 to 4 concrete, actionable teaching interventions tied to evidence.',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short action title.' },
          action: { type: 'string', description: 'Practical step the educator can apply next session.' },
          rationale: { type: 'string', description: 'Why this addresses the observed pattern.' },
          targetWindow: { type: 'string', description: 'Recommended timing in the next lecture.' },
          priority: { type: 'string', enum: ['High', 'Medium', 'Low'] },
          metricEvidence: { type: 'string', description: 'Specific metric value from telemetry that justifies this.' },
        },
        required: ['title', 'action', 'rationale', 'targetWindow', 'priority', 'metricEvidence'],
      },
    },
    equityAndPrivacyNote: {
      type: 'string',
      description: 'A brief ethics/fairness caveat reminding the educator that aggregate proxies cannot diagnose individual comprehension, neurodivergence, or personal barriers.',
    },
  },
  required: ['summary', 'attentionHighlights', 'recommendations', 'equityAndPrivacyNote'],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(getGeminiClient()),
    });
  });

  app.post('/api/insights', async (req, res) => {
    const telemetry = sanitizeTelemetry(req.body?.telemetry);
    if (!telemetry) {
      res.status(400).json({ error: 'Invalid or missing anonymized telemetry payload.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in the server environment. You can run the Local Rule-Based Analysis offline.',
      });
      return;
    }

    const prompt = [
      'Analyze this strictly anonymized, aggregate classroom session telemetry packet.',
      'No student names, video frames, audio recordings, or biometric identifiers are included.',
      'Produce an evidence-grounded teaching intelligence report tailored to the numbers below.',
      'Avoid overclaiming causation; frame hypotheses transparently so educators can evaluate relevance, consistency, and usefulness.',
      '',
      JSON.stringify(telemetry, null, 2),
    ].join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'You are ClassPulse AI, a privacy-preserving classroom analytics advisor for educators. Rely strictly on supplied aggregate statistics. Write clear, non-judgmental, actionable instructional guidance in crisp academic language. Never invent student names, raw audio quotes, or unobserved classroom events.',
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: INSIGHT_SCHEMA,
        },
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty response. Try again or use local rule-based analysis.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json({
        source: 'gemini-helium',
        generatedAt: new Date().toISOString(),
        report: parsed,
      });
    } catch (err) {
      const mapped = formatGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/agent-chat', async (req, res) => {
    const telemetry = sanitizeTelemetry(req.body?.telemetry);
    const question = sanitizeText(req.body?.question, 600);
    const historyRaw = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];

    if (!telemetry || !question) {
      res.status(400).json({ error: 'Question and anonymized telemetry payload are required.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in the server environment. Switch to Local Rule-Based Analysis for offline summaries.',
      });
      return;
    }

    const transcript = historyRaw
      .map((m: unknown) => {
        const entry = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>;
        const role = entry.role === 'assistant' ? 'Advisor' : 'Educator';
        return `${role}: ${sanitizeText(entry.text, 500)}`;
      })
      .join('\n');

    const input = [
      'Anonymized session context:',
      JSON.stringify(telemetry),
      transcript ? `\nRecent conversation:\n${transcript}` : '',
      `\nEducator question: ${question}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input,
        system_instruction:
          'You are ClassPulse AI, a concise, privacy-preserving classroom analytics advisor. Answer using only the supplied anonymized aggregate telemetry. Keep answers under 140 words, cite exact figures, avoid speculation about individual students, and highlight limitations when data is sparse.',
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      });

      const answer = interaction.output_text?.trim();
      if (!answer) {
        res.status(502).json({ error: 'No response text received from Gemini.' });
        return;
      }

      res.json({
        source: 'gemini-helium',
        answer,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      const mapped = formatGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ClassPulse AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ClassPulse AI server:', err);
  process.exit(1);
});
