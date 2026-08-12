import { useEffect, useRef, useState } from "react";
import { Mic, Square, Upload } from "lucide-react";
import { formatLapTime, formatTimer, type RaceEntry, type Sample } from "@/lib/pitwall-data";

function encodeWav(chunks: Float32Array[], sampleRate: number) {
  const length = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const buffer = new ArrayBuffer(44 + length * 2);
  const view = new DataView(buffer);
  const write = (offset: number, value: string) => [...value].forEach((char, index) => view.setUint8(offset + index, char.charCodeAt(0)));
  write(0, "RIFF"); view.setUint32(4, 36 + length * 2, true); write(8, "WAVE"); write(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); write(36, "data"); view.setUint32(40, length * 2, true);
  let offset = 44;
  for (const chunk of chunks) for (const value of chunk) { const sample = Math.max(-1, Math.min(1, value)); view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true); offset += 2; }
  return new Blob([buffer], { type: "audio/wav" });
}

function Playback({ src, compact = false }: { src: string; compact?: boolean }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const toggle = async () => { const audio = audioRef.current; if (!audio) return; if (audio.paused) { await audio.play(); setPlaying(true); } else { audio.pause(); setPlaying(false); } };
  return <div className={`rounded-xl border border-border bg-background ${compact ? "p-2" : "p-3"}`}><audio ref={audioRef} className="hidden" src={src} onTimeUpdate={(event) => setProgress(event.currentTarget.duration ? event.currentTarget.currentTime / event.currentTarget.duration : 0)} onEnded={() => { setPlaying(false); setProgress(0); }} /><div className="flex items-center gap-3"><button type="button" onClick={toggle} className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">{playing ? "Ⅱ" : "▶"}</button><button type="button" aria-label="Seek in radio playback" onClick={(event) => { const audio = audioRef.current; if (!audio) return; const rect = event.currentTarget.getBoundingClientRect(); audio.currentTime = ((event.clientX - rect.left) / rect.width) * audio.duration; }} className="h-2 flex-1 overflow-hidden rounded-full bg-muted text-left"><span className="block h-full rounded-full bg-primary" style={{ width: `${progress * 100}%` }} /></button></div><p className="dot-text mt-2 text-[9px] text-muted-foreground">{playing ? "PLAYING RADIO CAPTURE" : "PLAY RADIO CAPTURE"}</p></div>;
}

export function AudioPanel({ sample, history, historyAudio, onSelectHistory, onTelemetryChange, onClearHistory, onFileUpload, processing }: { sample: Sample | null; history: RaceEntry[]; historyAudio: Record<string, string>; onSelectHistory: (entry: RaceEntry) => void; onTelemetryChange: (lap: number, lapTime: string) => void; onClearHistory: () => void; onFileUpload: (file: File, lap: number, lapTime: string) => void; processing: boolean }) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [lapNumber, setLapNumber] = useState("");
  const [lapTime, setLapTime] = useState("");
  const [fileName, setFileName] = useState("");
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [levels, setLevels] = useState<number[]>(() => Array.from({ length: 48 }, () => 0.1));
  const inputRef = useRef<HTMLInputElement>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationRef = useRef<number | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const startedRef = useRef(0);

  useEffect(() => { setLapNumber(sample ? String(sample.lap) : ""); setLapTime(sample?.lapTime ? formatLapTime(sample.lapTime) : ""); }, [sample?.id]);

  useEffect(() => {
    if (!recording) return;
    const update = () => {
      setElapsed((performance.now() - startedRef.current) / 1000);
      const analyser = analyserRef.current;
      if (analyser) {
        const values = new Uint8Array(analyser.fftSize);
        analyser.getByteTimeDomainData(values);
        const next = Array.from({ length: 48 }, (_, index) => {
          const start = Math.floor(index * values.length / 48);
          const end = Math.floor((index + 1) * values.length / 48);
          let peak = 0;
          for (let cursor = start; cursor < end; cursor += 1) peak = Math.max(peak, Math.abs(values[cursor] - 128) / 128);
          return Math.max(0.08, peak);
        });
        setLevels(next);
      }
      animationRef.current = requestAnimationFrame(update);
    };
    animationRef.current = requestAnimationFrame(update);
    return () => { if (animationRef.current) cancelAnimationFrame(animationRef.current); };
  }, [recording]);

  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl); }, [audioUrl]);

  const submit = (file: File) => { const chosenLap = Number(lapNumber) || 0; if (audioUrl) URL.revokeObjectURL(audioUrl); setAudioUrl(URL.createObjectURL(file)); setFileName(file.name); onFileUpload(file, chosenLap, lapTime); if (chosenLap > 0) setLapNumber(String(chosenLap + 1)); setLapTime(""); };

  const stopRecording = () => {
    processorRef.current?.disconnect();
    analyserRef.current?.disconnect();
    contextRef.current?.close();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    setRecording(false);
    const context = contextRef.current;
    const wav = encodeWav(chunksRef.current, context?.sampleRate ?? 44100);
    submit(new File([wav], "live-radio.wav", { type: "audio/wav" }));
    chunksRef.current = [];
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const context = new AudioContext();
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      const processor = context.createScriptProcessor(4096, 1, 1);
      processor.onaudioprocess = (event) => chunksRef.current.push(new Float32Array(event.inputBuffer.getChannelData(0)));
      source.connect(analyser); analyser.connect(processor); processor.connect(context.destination);
      contextRef.current = context; analyserRef.current = analyser; processorRef.current = processor; streamRef.current = stream; startedRef.current = performance.now(); setElapsed(0); setLevels(Array.from({ length: 48 }, () => 0.1)); setRecording(true);
    } catch { window.alert("Microphone access is required for live recording. Allow microphone access and try again."); }
  };

  const handleFile = (file: File) => { if (/audio\/(mpeg|wav|mp3)|\.(mp3|wav)$/i.test(`${file.type} ${file.name}`)) submit(file); else window.alert("Please choose an MP3 or WAV file."); };

  return <section className="panel flex h-full flex-col gap-5 p-5">
    <div className="flex items-baseline justify-between"><h2 className="dot-text text-xs text-muted-foreground">01 / Radio Input</h2><span className="dot-text text-[10px] text-muted-foreground">LIVE CAPTURE · .WAV / .MP3</span></div>
    <div className="grid grid-cols-2 gap-3"><label className="dot-text text-[10px] text-muted-foreground">Lap number<input value={lapNumber} onChange={(event) => setLapNumber(event.target.value)} onBlur={() => onTelemetryChange(Number(lapNumber), lapTime)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); onTelemetryChange(Number(lapNumber), lapTime); } }} placeholder="Enter lap" className="mt-2 w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label><label className="dot-text text-[10px] text-muted-foreground">Lap time<input value={lapTime} onChange={(event) => setLapTime(event.target.value)} onBlur={() => onTelemetryChange(Number(lapNumber), lapTime)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); onTelemetryChange(Number(lapNumber), lapTime); } }} placeholder="m:ss.sss" className="mt-2 w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label><button type="button" onClick={() => onTelemetryChange(Number(lapNumber), lapTime)} className="dot-text col-span-2 rounded-lg border border-primary/60 bg-primary/10 px-3 py-2 text-[10px] text-primary">COMMIT LAP TELEMETRY</button></div>
    <button type="button" disabled={processing} onClick={recording ? stopRecording : startRecording} className={`dot-text flex items-center justify-center gap-3 rounded-xl border px-4 py-5 text-sm ${recording ? "border-primary bg-primary/10 text-primary glow-red" : "border-border bg-secondary text-foreground"}`}><span className={`grid size-10 place-items-center rounded-full ${recording ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{recording ? <Square className="size-4" fill="currentColor" /> : <Mic className="size-5" />}</span>{recording ? `STOP RECORDING · ${formatTimer(elapsed)}` : "START LIVE RECORDING"}</button>
    <div className="flex h-16 items-center gap-1 overflow-hidden rounded-xl border border-border bg-background px-3">{levels.map((level, index) => <span key={index} className={`flex-1 rounded-full ${recording ? "bg-primary" : "bg-muted-foreground/30"}`} style={{ height: `${Math.max(8, level * 100)}%` }} />)}</div>
    <div onClick={() => !processing && inputRef.current?.click()} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); const file = event.dataTransfer.files[0]; if (file) handleFile(file); }} className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center ${dragging ? "border-primary bg-primary/5" : "border-border"}`}><input ref={inputRef} type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) handleFile(file); event.target.value = ""; }} /><Upload className="size-5 text-muted-foreground" /><p className="dot-text text-[11px] text-primary">{fileName || "Upload an MP3/WAV instead"}</p></div>
    {audioUrl && <div><p className="dot-text mb-2 text-[10px] text-muted-foreground">PLAYBACK · CAPTURED RADIO</p><Playback src={audioUrl} /></div>}
    <div className="min-h-0 flex-1 rounded-xl border border-border bg-background p-3"><div className="mb-3 flex items-center justify-between"><p className="dot-text text-[10px] text-muted-foreground">RACE RADIO ARCHIVE · {history.length} CALLS</p>{history.length > 0 && <button type="button" onClick={onClearHistory} className="dot-text text-[9px] text-stressed">CLEAR ARCHIVE</button>}</div>{history.length === 0 ? <p className="dot-text text-[10px] text-muted-foreground">Processed calls will remain here for this browser.</p> : <div className="max-h-48 space-y-2 overflow-y-auto">{history.map((entry) => <div key={entry.id} className={`rounded-lg border p-2 ${sample?.id === entry.id ? "border-primary bg-primary/10" : "border-border"}`}><button type="button" onClick={() => onSelectHistory(entry)} className="w-full text-left"><span className="dot-text block text-[10px] text-foreground">Lap {entry.lap} · {entry.mood}</span><span className="dot-text block text-[9px] text-muted-foreground">{entry.fileName} · {new Date(entry.createdAt).toLocaleTimeString()}</span></button>{historyAudio[entry.id] && <div className="mt-2"><Playback src={historyAudio[entry.id]} compact /></div>}</div>)}</div>}</div>
    <p className="dot-text text-[10px] text-muted-foreground">{processing ? "Processing locally with Whisper and emotion analysis..." : sample ? `Last processed: Lap ${sample.lap}` : "No radio call processed yet."}</p>
  </section>;
}
