# SleepGuard — Real-Time AI Drowsiness & Sleep Detector

A browser-based, real-time drowsiness and sleep detection web application built with **React (Vite)** and **MediaPipe Face Landmarker**. SleepGuard tracks eye closure duration using live webcam landmarks, triggers instant audio-visual alerts, and monitors fatigue patterns over a rolling 5-minute window — running locally in the browser with no backend server required.

---

## Features

- **Real-Time Eye Aspect Ratio (EAR) Tracking:** Extracts 478 3D facial landmarks via MediaPipe (`@mediapipe/tasks-vision`) and calculates live EAR scores across both eyes.
- **Instant Drowsiness Alert & Web Audio Alarm:** Triggers a visual warning banner and synthesized Web Audio API tone (no external MP3 files needed) when eyes stay closed beyond the drowsiness threshold.
- **Session Insights & Mood Detection:**
  - Tracks total sleep episodes detected during a session.
  - Uses a rolling **5-minute sliding window** to classify user state as **Active** or **Sleepy** (switches to *Sleepy* if 2 or more drowsiness events occur within 5 minutes) with actionable rest suggestions.
- **Manual Camera & Audio Controls:** Explicit **Start Camera / Stop Camera** hardware stream toggles, sound mute/unmute pill, and one-click session stats reset.
- **Zero-Server Privacy:** All computer vision inference runs client-side via WebAssembly and GPU acceleration; no video frames leave the user's device.

---

## How It Works

SleepGuard computes the **Eye Aspect Ratio (EAR)** from 6 landmark coordinates around each eye:

$$\text{EAR} = \frac{\Vert{}p_2 - p_6\Vert{} + \Vert{}p_3 - p_5\Vert{}}{2 \cdot \Vert{}p_1 - p_4\Vert{}}$$

1. **Open Eyes:** EAR typically stays between `0.25` and `0.35`.
2. **Closed Eyes:** EAR drops below `0.21`.
3. **Drowsiness Trigger:** Normal blinks last only a few frames. If the average EAR remains below `0.21` for more than **45 consecutive frames** (~1.5 seconds), SleepGuard flags a drowsiness episode, increments the session counter, and activates the alert state.

---

## Tech Stack

- **Frontend:** React 19, Vite, CSS3 (Glassmorphic Dark UI)
- **Machine Learning:** `@mediapipe/tasks-vision` (Face Landmarker GPU delegate)
- **Audio:** Native Web Audio API (`OscillatorNode` + `GainNode`)

---

## Project Structure

```text
sleep-detector/
├── index.html          # Google Fonts (Plus Jakarta Sans & JetBrains Mono) + root mount
├── package.json
└── src/
    ├── main.jsx        # React entry point
    ├── App.jsx         # MediaPipe setup, EAR calculation, 5-min mood window & UI
    └── App.css         # Responsive split-stage glassmorphic styling