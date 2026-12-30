# ClassPulse AI

**A Privacy-Preserving Multimodal Attendance and Classroom Engagement Intelligence Agent**

- **Live Published App:** [https://ais-pre-coatcjxb3j2sr5b3jivwlh-1056344939513.asia-southeast1.run.app](https://ais-pre-coatcjxb3j2sr5b3jivwlh-1056344939513.asia-southeast1.run.app)

---

## Overview

ClassPulse AI is a local-first, privacy-preserving classroom intelligence application that automates attendance tracking and analyzes classroom engagement using on-device optical motion analysis, Web Audio speech-band processing, configurable multimodal fusion, and transparent AI-assisted teaching insights.

Raw video frames, microphone waveforms, and student display names remain strictly inside the browser. Session records, rosters, multimodal weights, attendance thresholds, and educator evaluations persist locally in `localStorage`.

## Problem Statement

Traditional attendance systems record only student presence and offer little visibility into classroom engagement, participation balance, or attention fluctuations. ClassPulse AI addresses this gap by combining presence-duration attendance tracking with multimodal engagement analytics and educator-evaluated teaching recommendations—without storing or transmitting raw video, audio, or biometric identifiers.

## Key Objectives

1. **Understand Multimodal AI Concepts** — Combines vision motion stability, speech-band audio activity, and interaction cadence through an adjustable fusion formula.
2. **Implement Automated Attendance Tracking** — Tracks anonymous participant dwell times with configurable present/partial thresholds, arrival grace windows, manual overrides, and CSV export.
3. **Analyze Classroom Engagement Patterns** — Visualizes time-series engagement curves, speech activity intervals, and zone-by-zone occupancy across the classroom.
4. **Evaluate AI-Generated Teaching Insights** — Pairs AI-generated and deterministic rule-based recommendations with a human-in-the-loop rubric scoring **Relevance**, **Consistency**, and **Usefulness** (1–5).
5. **Deliver an Integrated Local-First System** — Unifies sensing, attendance, analytics, recommendations, governance, and archive export in a single responsive workspace.

## Features

- **Overview Dashboard**
  - Switch between recorded sessions and starter datasets.
  - Review KPI summary cards (Composite Engagement, Weighted Attendance, Audio Participation, Visual Stability).
  - Explore the interactive **Multimodal Engagement Timeline** with toggleable series and baseline voice-activity markers.
  - Adjust **Visual**, **Audio**, and **Interaction** fusion weights in real time.
- **Live Multimodal Sensing Studio**
  - **Simulated classroom feed**: Interactive 16-seat classroom hall with clickable occupancy toggles and `Lecture`, `Discussion`, and `Attention dip` scenario presets.
  - **Live camera & audio**: On-device pixel-grid optical motion tracking across 6 classroom zones (3×2 grid) and Web Audio API RMS/speech-band analysis (`300–3400 Hz`), rendered with `silhouette`, `wireframe`, or `blurred` privacy display modes.
  - Records elapsed duration, active anonymous tracks, silence blocks, and dwell timers directly to a saved session.
- **Attendance Ledger**
  - Presence-duration derivation with live sliders for **Present threshold**, **Partial / late threshold**, and **Arrival grace window**.
  - Filter by status, search by ID/name/zone, apply manual status overrides, add local roster entries, toggle **Anonymize names**, and export to **CSV**.
  - Includes a default 16-student Indian roster (`CP-101` to `CP-116`) editable locally.
- **Insights Agent & Evaluation Rubric**
  - Inspect the exact anonymized JSON telemetry packet before running analysis via the built-in **Privacy audit** panel.
  - **Offline Rule Engine**: Deterministic client-side analyzer that runs with zero network calls.
  - **AI Insights & Q&A**: Optional server-side Gemini analysis (`/api/insights` and `/api/agent-chat`) using only anonymized aggregate metrics with `store: false`.
  - Record and persist **Relevance**, **Consistency**, and **Usefulness** scores alongside educator notes.
- **Privacy & Sessions**
  - Inspect local browser storage usage, export the full archive as **JSON**, restore starter sessions, or clear local data.
  - View the data boundary matrix and aggregate educator rubric averages across reviewed reports.

## Privacy Data Boundary

| Stays Strictly On Device | Sent Only on Explicit AI Request |
| --- | --- |
| Camera video frames & pixel motion buffers | Course code, topic, and session duration |
| Microphone waveforms & FFT frequency bins | Numeric engagement timeline (`0–100` indices) |
| Student display names & local ID mappings | Aggregate zone occupancy & speech ratio `%` |
| Manual attendance overrides & rubric notes | Total present / partial / absent counts |

> **Note:** Live camera mode performs coarse zone-level optical motion and occupancy tracking rather than individual facial recognition, preserving privacy and avoiding external ML model downloads.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, custom interactive SVG charts
- **Backend:** Express, Node.js, TypeScript (`tsx`), `@google/genai` (Interactions API with `store: false`)
- **Browser APIs:** MediaDevices (`getUserMedia`), HTML Canvas 2D, Web Audio API (`AnalyserNode`), `localStorage`

## Project Structure

```text
├── index.html                        # HTML entry point and typography setup
├── metadata.json                     # App metadata and frame permissions
├── package.json                      # Scripts and dependencies
├── server.ts                         # Express server & privacy-sanitized Gemini endpoints
├── vite.config.ts                    # Vite configuration
└── src/
    ├── App.tsx                       # App shell, navigation sidebar, and local state wiring
    ├── index.css                     # Tailwind CSS v4 theme tokens and base styles
    ├── main.tsx                      # React root mount
    ├── types/
    │   └── classroom.ts              # Shared TypeScript interfaces
    ├── lib/
    │   ├── analysis.ts               # Multimodal fusion, threshold logic, offline rule engine
    │   ├── sensing.ts                # On-device audio/motion extractors & seat simulator
    │   └── storage.ts                # localStorage persistence, starter data, CSV/JSON export
    └── components/
        ├── OverviewView.tsx
        ├── LiveSessionView.tsx
        ├── AttendanceView.tsx
        ├── InsightsView.tsx
        ├── PrivacySessionsView.tsx
        └── charts/
            ├── AudioSpectrumMeter.tsx
            ├── EngagementTimelineChart.tsx
            └── ZoneMatrixChart.tsx
```

## Local Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables** (optional for AI insights & Q&A)

   Copy `.env.example` to `.env` and set your Gemini API key if you want to enable the server-side `/api/insights` and `/api/agent-chat` endpoints:
   ```env
   GEMINI_API_KEY="your_gemini_api_key"
   APP_URL="http://localhost:3000"
   ```
   Without `GEMINI_API_KEY`, the application continues to work locally using the built-in offline rule engine for session insights.

3. **Run the development server**
   ```bash
   npm run dev
   ```
   The server starts on `http://localhost:3000`.

4. **Type-check and build**
   ```bash
   npm run lint
   npm run build
   ```

## License

Apache-2.0
