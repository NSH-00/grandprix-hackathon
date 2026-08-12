import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AudioPanel } from "@/components/pitwall/AudioPanel";
import { AnalysisPanel } from "@/components/pitwall/AnalysisPanel";
import { TelemetryPanel } from "@/components/pitwall/TelemetryPanel";
import { clearRaceEntries, loadRaceAudio, loadRaceEntries, parseLapTime, saveRaceEntry, type Mood, type RaceEntry, type Sample } from "@/lib/pitwall-data";

type BackendResponse = {
  transcript?: string;
  original_transcript?: string;
  mood?: string;
  stress?: number;
  pitch?: number;
  duration?: number;
};

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Silent Co-Driver — Radio Stress Detection Pit Wall" },
      { name: "description", content: "Detect driver stress from radio calls and correlate it with lap-time telemetry." },
    ],
  }),
  component: Index,
});

function normalizeMood(value?: string): Mood {
  const mood = value?.toUpperCase();
  return mood === "STRESSED" || mood === "TIRED" ? mood : "CALM";
}

function Index() {
  const [sample, setSample] = useState<Sample | null>(null);
  const [telemetry, setTelemetry] = useState<{ lap: number; time: number; mood: Mood }[]>([]);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<RaceEntry[]>([]);
  const [historyAudio, setHistoryAudio] = useState<Record<string, string>>({});

  useEffect(() => { loadRaceEntries().then((entries) => { setHistory(entries); setTelemetry(entries.filter((entry) => entry.lapTime > 0).map((entry) => ({ lap: entry.lap, time: entry.lapTime, mood: entry.mood }))); }).catch(() => setError("Could not open the local race archive.")); }, []);

  const updateTelemetry = async (lap: number, lapTimeText: string) => {
    const lapTime = parseLapTime(lapTimeText);
    if (!lap || lapTime <= 0) { setError("Enter a lap number and a valid lap time such as 1:33.780, then press Enter."); return; }
    setError(null);
    if (!sample) { setTelemetry((current) => [...current.filter((item) => item.lap !== lap), { lap, time: lapTime, mood: "CALM" }].sort((a, b) => a.lap - b.lap)); return; }
    const updatedSample = { ...sample, lap, lapTime };
    setSample(updatedSample);
    setTelemetry((current) => [...current.filter((item) => item.lap !== lap), { lap, time: lapTime, mood: sample.mood }].sort((a, b) => a.lap - b.lap));
    const existing = history.find((entry) => entry.id === sample.id);
    if (existing) { const audio = await loadRaceAudio(existing.id); if (audio) { const updatedEntry = { ...existing, lap, lapTime }; await saveRaceEntry(updatedEntry, audio); setHistory((current) => current.map((entry) => entry.id === existing.id ? updatedEntry : entry)); } }
  };

  const clearHistory = async () => { await clearRaceEntries(); setHistory([]); setTelemetry([]); setSample(null); setHistoryAudio({}); setError(null); };
  const handleFileUpload = async (audioFile: File, requestedLap: number, requestedLapTime: string) => {
    setProcessing(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("file", audioFile);
      const response = await fetch(`${API_BASE}/api/process-audio`, { method: "POST", body: formData });
      const data = (await response.json()) as BackendResponse;
      if (!response.ok) throw new Error(typeof data === "object" && data !== null && "detail" in data ? String((data as { detail: unknown }).detail) : "Backend processing failed. Check that FastAPI is running.");

      const mood = normalizeMood(data.mood);
      const liveLap = requestedLap || Math.max(...telemetry.map((item) => item.lap), ...history.map((item) => item.lap), 0) + 1;
      const lapTime = parseLapTime(requestedLapTime);
      const liveSample: Sample = {
        id: `live-${Date.now()}`,
        label: `Lap ${liveLap} (Live)`,
        source: "LIVE",
        lap: liveLap,
        mood,
        duration: data.duration ?? 8,
        transcript: data.transcript ?? data.original_transcript ?? "> NO TRANSCRIPT RETURNED",
        stress: Math.round(data.stress ?? 50),
        pitch: Math.round(data.pitch ?? 50),
        lapTime,
      };
      setSample(liveSample);
      if (lapTime > 0) setTelemetry((current) => [...current.filter((item) => item.lap !== liveLap), { lap: liveLap, time: lapTime, mood }]);
      const entry: RaceEntry = { ...liveSample, createdAt: Date.now(), fileName: audioFile.name };
      await saveRaceEntry(entry, audioFile);
      setHistory((current) => [entry, ...current]);
    } catch (uploadError) {
      setError(uploadError instanceof TypeError ? `Could not reach the local AI server at ${API_BASE}. Start FastAPI with: python -m uvicorn main:app --reload --port 8000` : uploadError instanceof Error ? uploadError.message : "Unable to process this audio file.");
    } finally {
      setProcessing(false);
    }
  };

  return (
    <main className="min-h-screen bg-background px-5 py-8 md:px-10">
      <header className="flex flex-wrap items-center justify-between gap-6 border-b border-border pb-6">
        <div className="flex items-center gap-4">
          <span className="size-3 rounded-full bg-primary animate-pulse-dot" aria-hidden />
          <h1 className="dot-text text-2xl font-bold md:text-4xl">Silent Co-Driver</h1>
          <span className="dot-text rounded-full border border-border px-2 py-1 text-[9px] text-muted-foreground">PIT WALL</span>
        </div>
        <p className="dot-text text-[10px] text-muted-foreground">Telemetry active · local microphone · Driver mood engine v0.9</p>
      </header>

      {processing && <p className="mt-4 rounded-xl border border-primary/60 p-3 text-xs text-primary">Processing audio locally. Whisper Small can take up to a minute on an i5 CPU for a longer clip; keep this page open.</p>}
      {error && <p className="mt-4 rounded-xl border border-stressed/60 p-3 text-xs text-stressed">{error}</p>}

      <div className="mt-8 grid gap-4 lg:grid-cols-3">
        <AudioPanel sample={sample} history={history} historyAudio={historyAudio} onTelemetryChange={updateTelemetry} onClearHistory={clearHistory} onSelectHistory={async (entry) => { const audio = await loadRaceAudio(entry.id); if (audio) setHistoryAudio((current) => ({ ...current, [entry.id]: URL.createObjectURL(audio) })); setSample(entry); }} onFileUpload={handleFileUpload} processing={processing} />
        <AnalysisPanel sample={sample} processing={processing} />
        <TelemetryPanel activeLap={sample?.lap ?? 0} laps={telemetry} />
      </div>

      <footer className="dot-text mt-10 flex justify-between border-t border-border pt-5 text-[10px] text-muted-foreground">
        <span>FIA-safe · pit-wall analysis only · no automated car control</span>
        <span>Local analysis · no radio data leaves this device</span>
      </footer>
    </main>
  );
}
