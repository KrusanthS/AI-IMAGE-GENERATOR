// pages/ImageGenPage.jsx
import { useState, useRef } from "react";
import { generateImage, pollJobStatus } from "../services/api";
import "../styles/ImageGen.css";

const EXAMPLES = [
  "Virat Kohli playing cover drive in rain",
  "Elon Musk giving a speech on stage",
  "Taylor Swift performing on stage",
  "Sunrise over mountains with birds flying",
  "Futuristic cyberpunk city at night",
  "Anime girl in neon Tokyo street",
  "Fantasy castle floating in clouds",
  "Astronaut riding a horse in space",
  "Cristiano Ronaldo celebrating a goal",
  "Old man smiling in golden hour light",
];

const PIPELINE_STEPS = [
  { key: "analyze",   label: "🔍 Analyzing Prompt",           pct: 5  },
  { key: "identity",  label: "🌐 Resolving Identity",          pct: 20 },
  { key: "fetch",     label: "📥 Fetching Reference Images",   pct: 30 },
  { key: "validate",  label: "✅ Validating Image Quality",    pct: 40 },
  { key: "prompt",    label: "✍️ Generating Cinematic Prompt", pct: 55 },
  { key: "generate",  label: "🎨 Generating Image (FLUX)",     pct: 75 },
  { key: "refine",    label: "✨ Refining Face (CodeFormer)",  pct: 88 },
  { key: "upload",    label: "☁️ Uploading to Cloud",          pct: 95 },
];

const getActiveStep = (progress) => {
  for (let i = PIPELINE_STEPS.length - 1; i >= 0; i--) {
    if (progress >= PIPELINE_STEPS[i].pct) return i;
  }
  return 0;
};

const ImageGenPage = () => {
  const [prompt, setPrompt] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const [currentStep, setCurrentStep] = useState("");
  const [jobStatus, setJobStatus] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const abortRef = useRef(false);

  const handleGenerate = async (isRetry = false) => {
    if (!prompt.trim() || loading) return;
    abortRef.current = false;
    setLoading(true);
    setError("");
    setResult(null);
    setProgress(0);
    setCurrentStep("Queuing job...");
    setJobStatus("queued");
    if (!isRetry) setRetryCount(0);

    try {
      // Step 1: Enqueue job — returns immediately
      const enqueueRes = await generateImage(prompt.trim());

      // Cache hit — instant result
      if (enqueueRes.fromCache) {
        setProgress(100);
        setCurrentStep("Loaded from cache ⚡");
        setJobStatus("completed");
        setResult(enqueueRes.data);
        setLoading(false);
        return;
      }

      const { jobId } = enqueueRes;
      setJobStatus("processing");
      setCurrentStep("Job queued, starting...");

      // Step 2: Poll for result
      const finalJob = await pollJobStatus(
        jobId,
        ({ progress: pct, step, status }) => {
          if (abortRef.current) return;
          setProgress(pct || 0);
          setCurrentStep(step || "Processing...");
          setJobStatus(status);
        },
        3000,   // poll every 3s
        360000  // max 6 min
      );

      if (abortRef.current) return;

      setProgress(100);
      setCurrentStep("Complete ✓");
      setJobStatus("completed");
      setResult(finalJob.data);
    } catch (err) {
      if (abortRef.current) return;
      setJobStatus("failed");
      setError(err.message || "Generation failed. Please try again.");
    } finally {
      if (!abortRef.current) setLoading(false);
    }
  };

  const handleRetry = () => {
    setRetryCount((c) => c + 1);
    handleGenerate(true);
  };

  const handleCancel = () => {
    abortRef.current = true;
    setLoading(false);
    setJobStatus("");
    setCurrentStep("");
    setProgress(0);
  };

  const handleDownload = () => {
    if (!result) return;
    const link = document.createElement("a");
    link.href = result.imageUrl;
    link.download = `ai-image-${Date.now()}.png`;
    link.target = "_blank";
    link.click();
  };

  const activeStepIndex = getActiveStep(progress);

  return (
    <div className="imagegen-page">
      <div className="imagegen-page__header">
        <h1>🎨 AI Image Generator</h1>
        <p>
          Describe anything — scenes, celebrities, objects, fantasy worlds.
          Celebrity names trigger the full identity pipeline automatically.
        </p>
      </div>

      <div className="imagegen-form-card">
        <h2>What do you want to create?</h2>
        <div className="imagegen-input-wrapper">
          <textarea
            id="prompt-input"
            name="prompt"
            className="imagegen-textarea"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleGenerate(); }
            }}
            placeholder='e.g. "Virat Kohli playing cricket in rain" or "Futuristic city at night"'
            disabled={loading}
            rows={3}
          />
          <button
            className="imagegen-generate-btn"
            onClick={() => handleGenerate()}
            disabled={!prompt.trim() || loading}
          >
            {loading ? (
              <div style={{ width: 16, height: 16, border: "2px solid rgba(255,255,255,0.4)", borderTopColor: "white", borderRadius: "50%", animation: "spin 0.7s linear infinite" }} />
            ) : "✦ Generate"}
          </button>
        </div>

        <div className="imagegen-examples">
          <p className="imagegen-examples__label">Try:</p>
          <div className="imagegen-examples__chips">
            {EXAMPLES.map((ex) => (
              <button key={ex} className="example-chip" onClick={() => setPrompt(ex)} disabled={loading}>
                {ex}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Real-time Pipeline Progress */}
      {loading && (
        <div className="imagegen-loading">
          {/* Progress bar */}
          <div className="progress-bar-wrapper">
            <div className="progress-bar-track">
              <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
            </div>
            <span className="progress-pct">{progress}%</span>
          </div>

          {/* Current step */}
          <p className="progress-current-step">{currentStep}</p>

          {/* Pipeline steps */}
          <div className="pipeline-steps">
            {PIPELINE_STEPS.map((s, i) => {
              const isDone = i < activeStepIndex;
              const isRunning = i === activeStepIndex;
              return (
                <div key={s.key} className={`pipeline-step ${isDone ? "done" : isRunning ? "running" : "pending"}`}>
                  <span className="pipeline-step__icon">
                    {isDone ? "✅" : isRunning ? "⏳" : "○"}
                  </span>
                  <span>{s.label}</span>
                </div>
              );
            })}
          </div>

          <div style={{ display: "flex", gap: "0.75rem", marginTop: "0.5rem" }}>
            <p className="imagegen-loading__note">
              {jobStatus === "queued" ? "⏳ Waiting in queue..." : "Processing... 30–120 seconds"}
            </p>
            <button
              onClick={handleCancel}
              style={{ fontSize: "0.75rem", color: "var(--text-muted)", background: "none", border: "none", cursor: "pointer", textDecoration: "underline" }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Error with retry */}
      {error && !loading && (
        <div className="imagegen-error">
          <span>⚠️</span>
          <span style={{ flex: 1 }}>{error}</span>
          <button
            onClick={handleRetry}
            style={{ padding: "0.3rem 0.75rem", background: "rgba(239,68,68,0.2)", border: "1px solid rgba(239,68,68,0.4)", borderRadius: "6px", color: "#fca5a5", cursor: "pointer", fontSize: "0.8rem", whiteSpace: "nowrap" }}
          >
            🔄 Retry {retryCount > 0 ? `(${retryCount})` : ""}
          </button>
        </div>
      )}

      {/* Result */}
      {result && !loading && (
        <div className="imagegen-result">
          <h2>Generated Image</h2>

          {result.identity?.found && (
            <div className="identity-badge">
              <strong>🧠 {result.identity.name}</strong>
              {result.identity.description && <span>{result.identity.description}</span>}
              {result.referenceCount > 0 && (
                <span>📸 {result.referenceCount} reference images · multi-image face averaging</span>
              )}
            </div>
          )}

          <div className="imagegen-result-card">
            <img src={result.imageUrl} alt={result.identity?.name || prompt} loading="lazy" />
            <div className="imagegen-result-card__footer">
              <p className="imagegen-result-card__prompt">
                📝 {result.prompt?.slice(0, 140)}{result.prompt?.length > 140 ? "..." : ""}
              </p>
              <button className="download-btn" onClick={handleDownload}>⬇ Download</button>
            </div>
          </div>

          <p style={{ marginTop: "0.75rem", fontSize: "0.8rem", color: "var(--text-muted)" }}>
            ⚡ {result.generatedBy} ·{" "}
            {result.identity?.found ? `Identity: ✅ ${result.identity.name}` : "General Scene"} · Saved to Gallery ✓
          </p>
        </div>
      )}
    </div>
  );
};

export default ImageGenPage;
