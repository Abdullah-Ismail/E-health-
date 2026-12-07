// Server-rendered SVG growth chart: WHO percentile curves (3rd to 97th) and the child's points.
import { curves, MAX_MONTHS, type Measure, type GrowthPoint } from "@/lib/growth";

const W = 640, H = 320, PAD = { l: 48, r: 44, t: 16, b: 34 };

export default function GrowthChart({ measure, gender, points }: { measure: Measure; gender: string; points: GrowthPoint[] }) {
  const cs = curves(measure, gender);
  const lo = Math.floor(Math.min(...cs[0].points.map((p) => p[1])) * 0.95);
  const hi = Math.ceil(Math.max(...cs[cs.length - 1].points.map((p) => p[1])) * 1.02);
  const x = (m: number) => PAD.l + (m / MAX_MONTHS) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - ((v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const unit = measure === "weight" ? "kg" : "cm";
  const mine = points.filter((p) => p.months <= MAX_MONTHS && (measure === "weight" ? p.weight : p.height) != null);
  const step = measure === "weight" ? 2 : 10;
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`${measure === "weight" ? "Weight" : "Length and height"} for age, WHO percentiles`}>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="#f1f5f9" />
          <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end" fontSize="13" fill="#94a3b8">{v}</text>
        </g>
      ))}
      {[0, 12, 24, 36, 48, 60].map((m) => (
        <text key={m} x={x(m)} y={H - 12} textAnchor="middle" fontSize="13" fill="#94a3b8">{m === 0 ? "birth" : `${m / 12} y`}</text>
      ))}
      <text x={4} y={PAD.t - 4} fontSize="13" fill="#94a3b8">{unit}</text>
      {cs.map((c) => (
        <g key={c.p}>
          <polyline fill="none" stroke={c.p === 50 ? "#0d9488" : "#99f6e4"} strokeWidth={c.p === 50 ? 1.6 : 1.1} strokeDasharray={c.p === 3 || c.p === 97 ? "4 3" : undefined}
            points={c.points.map(([m, v]) => `${x(m).toFixed(1)},${y(v).toFixed(1)}`).join(" ")} />
          <text x={W - PAD.r + 4} y={y(c.points[MAX_MONTHS][1]) + 3} fontSize="12" fill="#64748b">P{c.p}</text>
        </g>
      ))}
      {mine.length > 1 && (
        <polyline fill="none" stroke="#1e293b" strokeWidth="1.2"
          points={mine.map((p) => `${x(p.months).toFixed(1)},${y((measure === "weight" ? p.weight : p.height)!).toFixed(1)}`).join(" ")} />
      )}
      {mine.map((p, i) => {
        const v = (measure === "weight" ? p.weight : p.height)!;
        return (
          <circle key={i} cx={x(p.months)} cy={y(v)} r="3.5" fill={p.source === "home" ? "#fff" : "#1e293b"} stroke="#1e293b" strokeWidth="1.4">
            <title>{`${p.date}: ${v} ${unit} (${p.source === "home" ? "home" : "clinic"})`}</title>
          </circle>
        );
      })}
    </svg>
  );
}
