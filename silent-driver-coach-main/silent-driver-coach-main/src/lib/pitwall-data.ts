export type Mood = "CALM" | "TIRED" | "STRESSED";

export type Lap = { lap: number; time: number; mood: Mood };

export type Sample = {
  id: string;
  label: string;
  source: "ARCHIVE" | "LIVE";
  lap: number;
  mood: Mood;
  duration: number;
  transcript: string;
  stress: number;
  pitch: number;
  lapTime: number;
};

export type RaceEntry = Sample & { createdAt: number; fileName: string };

const RACE_DB = "silent-co-driver-race";
const RACE_STORE = "radio-calls";

function openRaceDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(RACE_DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(RACE_STORE, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveRaceEntry(entry: RaceEntry, audio: Blob) {
  const db = await openRaceDb();
  await new Promise<void>((resolve, reject) => { const request = db.transaction(RACE_STORE, "readwrite").objectStore(RACE_STORE).put({ ...entry, audio }); request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); });
  db.close();
}

export async function loadRaceEntries() {
  const db = await openRaceDb();
  const entries = await new Promise<RaceEntry[]>((resolve, reject) => { const request = db.transaction(RACE_STORE, "readonly").objectStore(RACE_STORE).getAll(); request.onsuccess = () => resolve((request.result as RaceEntry[]).sort((a, b) => b.createdAt - a.createdAt)); request.onerror = () => reject(request.error); });
  db.close();
  return entries;
}

export async function loadRaceAudio(id: string) {
  const db = await openRaceDb();
  const audio = await new Promise<Blob | null>((resolve, reject) => { const request = db.transaction(RACE_STORE, "readonly").objectStore(RACE_STORE).get(id); request.onsuccess = () => resolve(request.result?.audio ?? null); request.onerror = () => reject(request.error); });
  db.close();
  return audio;
}

export async function clearRaceEntries() {
  const db = await openRaceDb();
  await new Promise<void>((resolve, reject) => { const request = db.transaction(RACE_STORE, "readwrite").objectStore(RACE_STORE).clear(); request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); });
  db.close();
}

export const moodMeta: Record<Mood, { dot: string; text: string }> = {
  CALM: { dot: "bg-calm", text: "text-calm" },
  TIRED: { dot: "bg-tired", text: "text-tired" },
  STRESSED: { dot: "bg-stressed", text: "text-stressed" },
};

export const formatTimer = (seconds: number) => {
  const safeSeconds = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const m = Math.floor(safeSeconds / 60);
  const s = Math.floor(safeSeconds % 60);
  const cs = Math.floor((safeSeconds * 100) % 100);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
};

export const formatLapTime = (seconds: number) => {
  const safe = Number.isFinite(seconds) ? seconds : 0;
  const m = Math.floor(safe / 60);
  const rest = safe - m * 60;
  return `${m}:${rest.toFixed(3).padStart(6, "0")}`;
};

export const parseLapTime = (value?: string) => {
  if (!value) return 0;
  const normalized = value.trim().replace(",", ".");
  const parts = normalized.split(":");
  if (parts.length === 1) return Number.isFinite(Number(parts[0])) ? Number(parts[0]) : 0;
  const minutes = Number(parts[parts.length - 2]);
  const seconds = Number(parts[parts.length - 1]);
  return Number.isFinite(minutes) && Number.isFinite(seconds) ? minutes * 60 + seconds : 0;
};

export const averageLapTime = (items: Lap[], mood: Mood) => {
  const filtered = items.filter((lap) => lap.mood === mood);
  if (!filtered.length) return null;
  return filtered.reduce((sum, lap) => sum + lap.time, 0) / filtered.length;
};
