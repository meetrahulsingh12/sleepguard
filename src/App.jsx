import { useEffect, useRef, useState } from "react";
import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import "./App.css";

const LEFT_EYE = [362, 385, 387, 263, 373, 380];
const RIGHT_EYE = [33, 160, 158, 133, 153, 144];
const FIVE_MINUTES_MS = 5 * 60 * 1000;
const SLEEP_HOLD_MS = 1500; // 1.5 seconds continuous closed eyes

function getPixelDistance(p1, p2, width, height) {
  const dx = (p1.x - p2.x) * width;
  const dy = (p1.y - p2.y) * height;
  return Math.hypot(dx, dy);
}

function calculateEAR(landmarks, indices, width, height) {
  const [p1, p2, p3, p4, p5, p6] = indices.map((i) => landmarks[i]);
  const vertical1 = getPixelDistance(p2, p6, width, height);
  const vertical2 = getPixelDistance(p3, p5, width, height);
  const horizontal = getPixelDistance(p1, p4, width, height);
  return (vertical1 + vertical2) / (2.0 * horizontal);
}

export default function App() {
  const videoRef = useRef(null);
  const landmarkerRef = useRef(null);
  const streamRef = useRef(null);
  const animationRef = useRef(null);
  const eyesClosedStartRef = useRef(null);
  const episodeCountedRef = useRef(false);
  const audioCtxRef = useRef(null);
  const soundEnabledRef = useRef(true);

  const [earValue, setEarValue] = useState("0.00");
  const [isSleeping, setIsSleeping] = useState(false);
  const [status, setStatus] = useState("Loading AI...");
  const [isCameraOn, setIsCameraOn] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [sleepCount, setSleepCount] = useState(0);
  const [sleepTimestamps, setSleepTimestamps] = useState([]);
  const [recentSleepsCount, setRecentSleepsCount] = useState(0);

  useEffect(() => {
    const updateWindow = () => {
      const cutoff = Date.now() - FIVE_MINUTES_MS;
      setRecentSleepsCount(sleepTimestamps.filter((ts) => ts >= cutoff).length);
    };

    updateWindow();
    const timer = setInterval(updateWindow, 5000);
    return () => clearInterval(timer);
  }, [sleepTimestamps]);

  const isSleepyMood = recentSleepsCount >= 2;

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      soundEnabledRef.current = !prev;
      return !prev;
    });
  };

  const resetStats = () => {
    setSleepCount(0);
    setSleepTimestamps([]);
    setRecentSleepsCount(0);
    episodeCountedRef.current = false;
  };

  const triggerAlarm = () => {
    if (!soundEnabledRef.current) return;
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") ctx.resume();

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(820, ctx.currentTime);
      gain.gain.setValueAtTime(0.25, ctx.currentTime);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.22);
    } catch (e) {
      console.warn("Audio blocked until user click:", e);
    }
  };

  const detectLoop = () => {
    const video = videoRef.current;
    const landmarker = landmarkerRef.current;

    if (video && video.readyState >= 2 && landmarker && streamRef.current) {
      const now = performance.now();
      const results = landmarker.detectForVideo(video, now);

      if (results.faceLandmarks?.length > 0) {
        const landmarks = results.faceLandmarks[0];
        const vw = video.videoWidth || 640;
        const vh = video.videoHeight || 480;

        // 1. Aspect-ratio corrected EAR
        const avgEAR =
          (calculateEAR(landmarks, LEFT_EYE, vw, vh) +
            calculateEAR(landmarks, RIGHT_EYE, vw, vh)) /
          2;

        setEarValue(avgEAR.toFixed(2));

        // 2. MediaPipe EyeBlink blendshapes (0 = open, 1 = fully closed)
        let avgBlinkScore = 0;
        if (results.faceBlendshapes?.length > 0) {
          const categories = results.faceBlendshapes[0].categories;
          const leftBlink =
            categories.find((c) => c.categoryName === "eyeBlinkLeft")?.score || 0;
          const rightBlink =
            categories.find((c) => c.categoryName === "eyeBlinkRight")?.score || 0;
          avgBlinkScore = (leftBlink + rightBlink) / 2;
        }

        // Dono signals verify karein taaki phone/laptop par false alarm na ho
        const areEyesClosed = avgEAR < 0.19 && avgBlinkScore > 0.55;

        if (areEyesClosed) {
          if (!eyesClosedStartRef.current) {
            eyesClosedStartRef.current = Date.now();
          }

          if (Date.now() - eyesClosedStartRef.current >= SLEEP_HOLD_MS) {
            setIsSleeping(true);
            triggerAlarm();

            if (!episodeCountedRef.current) {
              episodeCountedRef.current = true;
              const ts = Date.now();
              setSleepCount((prev) => prev + 1);
              setSleepTimestamps((prev) => [
                ...prev.filter((item) => item >= ts - FIVE_MINUTES_MS),
                ts,
              ]);
            }
          }
        } else {
          eyesClosedStartRef.current = null;
          episodeCountedRef.current = false;
          setIsSleeping(false);
        }
      }
    }

    if (streamRef.current) {
      animationRef.current = requestAnimationFrame(detectLoop);
    }
  };

  const startCamera = async () => {
    if (!landmarkerRef.current || streamRef.current) return;
    try {
      setStatus("Starting...");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadeddata = () => {
          setIsCameraOn(true);
          setStatus("Live");
          detectLoop();
        };
      }
    } catch (err) {
      console.error("Camera Error:", err);
      setStatus("Camera Blocked");
    }
  };

  const stopCamera = () => {
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    eyesClosedStartRef.current = null;
    episodeCountedRef.current = false;
    setIsCameraOn(false);
    setIsSleeping(false);
    setEarValue("0.00");
    setStatus("Paused");
  };

  useEffect(() => {
    let isCancelled = false;

    async function loadModel() {
      try {
        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
        );

        const faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          outputFaceBlendshapes: true,
          numFaces: 1,
        });

        if (isCancelled) return;
        landmarkerRef.current = faceLandmarker;
        setStatus("Ready");
      } catch (err) {
        console.error("Model Load Error:", err);
        setStatus("AI Load Error");
      }
    }

    loadModel();

    return () => {
      isCancelled = true;
      stopCamera();
    };
  }, []);

  return (
    <main className={`app-shell ${isSleeping ? "is-alert" : ""}`}>
      <header className="top-bar">
        <div className="brand-pill">
          <span className={`live-dot ${isCameraOn ? "active" : ""}`} />
          <span className="brand-title">SleepGuard-Real-Time AI Drowsiness & Sleep Detector</span>
          <span className="status-tag">{status}</span>
        </div>

        <div className="header-actions">
          <button
            className={`cam-btn ${isCameraOn ? "stop" : "start"}`}
            onClick={isCameraOn ? stopCamera : startCamera}
          >
            {isCameraOn ? "Stop Camera" : "Start Camera"}
          </button>

          <button className="sound-pill" onClick={toggleSound}>
            {soundEnabled ? "Sound On" : "Muted"}
          </button>
        </div>
      </header>

      <section className="stage-grid">
        <div className={`camera-box ${isSleeping ? "alert-ring" : ""}`}>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`camera-feed ${!isCameraOn ? "hidden" : ""}`}
          />

          {!isCameraOn && (
            <div className="camera-off-placeholder">
              <p className="off-title">Camera is Off</p>
              <button className="cam-btn start" onClick={startCamera}>
                Start Camera
              </button>
            </div>
          )}

          {isSleeping && isCameraOn && (
            <div className="wake-banner">
              <span>EYES CLOSED — WAKE UP</span>
            </div>
          )}
        </div>

        <aside className="insights-panel">
          <div className="panel-top">
            <span className="panel-heading">SESSION INSIGHTS</span>
            <button className="reset-btn" onClick={resetStats} title="Reset Counter">
              Reset
            </button>
          </div>

          <div className="stat-block">
            <span className="stat-label">SLEEP DETECTED</span>
            <div className="stat-row">
              <span className="stat-number">{sleepCount}</span>
              <span className="stat-sub">{recentSleepsCount} in last 5 min</span>
            </div>
          </div>

          <div className="panel-divider" />

          <div className="stat-block">
            <span className="stat-label">CURRENT MOOD</span>
            <div className="mood-row">
              <span className={`mood-pill ${isSleepyMood ? "sleepy" : "active"}`}>
                <span className="mood-dot" />
                {isSleepyMood ? "Sleepy" : "Active"}
              </span>
            </div>
          </div>

          <div className="panel-divider" />

          <div className={`suggestion-box ${isSleepyMood ? "warn" : "normal"}`}>
            <span className="suggestion-label">SUGGESTION</span>
            <p className="suggestion-text">
              {isSleepyMood
                ? "Take rest because you are sleepy."
                : "You're active and alert. Keep going!"}
            </p>
          </div>
        </aside>
      </section>

      <footer className="bottom-dock">
        <div className="metric-card">
          <span className="metric-label">EYE RATIO</span>
          <span className="metric-value">{earValue}</span>
        </div>

        <div className="divider" />

        <div className="metric-card">
          <span className="metric-label">FOCUS STATE</span>
          <span className={`state-badge ${!isCameraOn ? "idle" : isSleeping ? "danger" : "safe"}`}>
            {!isCameraOn ? "Standby" : isSleeping ? "Drowsy" : "Locked In"}
          </span>
        </div>
      </footer>
    </main>
  );
}
