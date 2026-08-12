import { CartesianGrid, Dot, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { averageLapTime, formatLapTime, moodMeta, type Lap, type Mood } from "@/lib/pitwall-data";

const moodVar: Record<Mood, string> = { CALM: "var(--calm)", TIRED: "var(--tired)", STRESSED: "var(--stressed)" };

function ChartTooltip({ active, payload }: { active?: boolean; payload?: { payload: Lap }[] }) {
  const d = payload?.[0]?.payload;
  if (!active || !d) return null;
  return <div className="panel px-3 py-2"><p className="dot-text text-[10px] text-muted-foreground">Lap {d.lap}</p><p className="dot-text text-sm">{formatLapTime(d.time)}</p><p className={`dot-text text-[10px] ${moodMeta[d.mood].text}`}>{d.mood}</p></div>;
}

export function TelemetryPanel({ activeLap, laps }: { activeLap: number; laps: Lap[] }) {
  const active = laps.find((lap) => lap.lap === activeLap) ?? laps[laps.length - 1];
  const calmAverage = averageLapTime(laps, "CALM");
  const activeTime = active?.time ?? 0;
  const paceLoss = calmAverage == null ? 0 : activeTime - calmAverage;
  const stressedAverage = averageLapTime(laps, "STRESSED");
  const stressedLoss = stressedAverage == null || calmAverage == null ? 0 : stressedAverage - calmAverage;
  const signed = (value: number) => `${value >= 0 ? "+" : ""}${value.toFixed(3)}s`;

  return (
    <section className="panel flex h-full flex-col p-5">
      <div className="flex items-baseline justify-between"><h2 className="dot-text text-xs text-muted-foreground">04 / Telemetry</h2><span className="dot-text text-[10px] text-muted-foreground">Lap time vs mood</span></div>
      <div className="mt-5 flex flex-wrap gap-2">{laps.length ? laps.map((lap) => <span key={lap.lap} className={`dot-text rounded-full px-2.5 py-1 text-[9px] ${lap.lap === activeLap ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}>{lap.lap}</span>) : <span className="dot-text text-[10px] text-muted-foreground">No lap telemetry yet</span>}</div>
      <div className="mt-4 h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={laps} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} /><XAxis dataKey="lap" stroke="var(--muted-foreground)" tick={{ fontFamily: "var(--font-dot)", fontSize: 10 }} tickLine={false} /><YAxis domain={[89, 92.5]} stroke="var(--muted-foreground)" tick={{ fontFamily: "var(--font-dot)", fontSize: 10 }} tickLine={false} tickFormatter={(v: number) => v.toFixed(1)} /><Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--border)" }} />
            <Line type="monotone" dataKey="time" stroke="var(--foreground)" strokeWidth={1.5} activeDot={false} dot={(props: { cx?: number; cy?: number; payload?: Lap; index?: number }) => { const { cx, cy, payload, index } = props; if (cx == null || cy == null || !payload) return <g key={`e-${index}`} />; const selected = payload.lap === activeLap; return <Dot key={`dot-${payload.lap}`} cx={cx} cy={cy} r={selected ? 7 : 3.5} fill={moodVar[payload.mood]} stroke={selected ? "var(--foreground)" : "none"} strokeWidth={selected ? 2 : 0} />; }} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t border-border pt-4">{(["CALM", "TIRED", "STRESSED"] as Mood[]).map((mood) => { const group = laps.filter((lap) => lap.mood === mood); const average = averageLapTime(laps, mood); return <div key={mood} className="flex items-center gap-2"><span className={`size-2 rounded-full ${moodMeta[mood].dot}`} /><span className="dot-text text-[10px] text-muted-foreground">{mood} · {average == null ? "—" : formatLapTime(average)} ({group.length})</span></div>; })}</div>

      <dl className="mt-4 grid grid-cols-3 gap-3"><div className="rounded-xl border border-border bg-background p-3"><dt className="dot-text text-[10px] text-muted-foreground">Active lap</dt><dd className="dot-text mt-1 text-xl tabular-nums">{active?.lap ?? "—"}</dd></div><div className="rounded-xl border border-border bg-background p-3"><dt className="dot-text text-[10px] text-muted-foreground">Lap time</dt><dd className="dot-text mt-1 text-xl tabular-nums">{active ? formatLapTime(activeTime) : "—"}</dd></div><div className="rounded-xl border border-border bg-background p-3"><dt className="dot-text text-[10px] text-muted-foreground">Pace loss vs calm avg</dt><dd className={`dot-text mt-1 text-xl tabular-nums ${paceLoss > 0 ? "text-stressed" : "text-muted-foreground"}`}>{calmAverage == null ? "—" : signed(paceLoss)}</dd></div></dl>
      <p className="dot-text mt-3 text-[9px] leading-relaxed text-muted-foreground">Pace loss vs calm avg = current lap time minus the average calm-lap time. Add calm and comparison laps to calculate it.</p>

      {stressedAverage != null && calmAverage != null && <div className="mt-4 rounded-2xl border border-stressed glow-red bg-background p-4"><div className="flex items-center gap-2"><span className="size-2 rounded-full bg-stressed animate-pulse-dot" aria-hidden /><h3 className="dot-text text-[10px] text-stressed">Insights / Impact Summary</h3></div><p className="dot-text mt-3 text-[11px] leading-relaxed text-foreground">During stressed laps, average pace is {signed(stressedLoss)} slower than calm laps ({formatLapTime(stressedAverage)} vs calm average {formatLapTime(calmAverage)}).</p></div>}
    </section>
  );
}
