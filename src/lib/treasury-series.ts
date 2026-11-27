/** Pure helpers for the Treasury Position visuals (read-only; no accounting logic lives here). */

const pad = (x: number) => String(x).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The last `n` calendar days ending on `today` (YYYY-MM-DD), oldest first. */
export function lastDays(n: number, today: string): string[] {
  const [y, m, d] = today.split("-").map(Number);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(iso(new Date(y!, (m ?? 1) - 1, (d ?? 1) - i)));
  return out;
}

type FundRows = { opening: number; rows: { e: { date: string }; bal: number }[] };

/** End-of-day combined balance of the given funds for each day. Rows must be date-sorted (fundLedger already is). */
export function balanceSeries(funds: FundRows[], days: string[]): number[] {
  const ptr = funds.map(() => 0);
  return days.map((day) =>
    funds.reduce((sum, f, i) => {
      let p = ptr[i]!;
      while (p < f.rows.length && f.rows[p]!.e.date <= day) p++;
      ptr[i] = p;
      return sum + (p > 0 ? f.rows[p - 1]!.bal : f.opening);
    }, 0),
  );
}

/** Fractions (0..1) of the positive values; negatives count as zero. Empty when there is nothing positive. */
export function shares(values: number[]): number[] {
  const v = values.map((x) => Math.max(0, x));
  const total = v.reduce((a, b) => a + b, 0);
  return total > 0 ? v.map((x) => x / total) : [];
}

/** Combined balance of the funds after each day on which something changed it (opening balance first), last `max` points. */
export function activitySeries(funds: FundRows[], today: string, max = 12): number[] {
  const dates = [...new Set(funds.flatMap((f) => f.rows.map((r) => r.e.date)).filter((d) => d <= today))].sort();
  const start = funds.reduce((t, f) => t + f.opening, 0);
  const vals = [start, ...balanceSeries(funds, dates)];
  const out = vals.filter((v, i) => i === 0 || v !== vals[i - 1]);
  return out.slice(-max);
}

/** Combined balance at the end of each of the last `days` days (carried forward on quiet days), sampled to `samples` points. */
export function dailySeries(funds: FundRows[], today: string, days = 30, samples = 10): number[] {
  const dates = [...new Set(funds.flatMap((f) => f.rows.map((r) => r.e.date)).filter((d) => d <= today))].sort();
  const start = funds.reduce((t, f) => t + f.opening, 0);
  const after = balanceSeries(funds, dates);
  const balanceOn = (iso: string) => { let v = start; for (let i = 0; i < dates.length && dates[i]! <= iso; i++) v = after[i]!; return v; };
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const isoOf = (back: number) => { const x = new Date(y, m - 1, d - back); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  const out: number[] = [];
  for (let i = 0; i < samples; i++) out.push(balanceOn(isoOf(Math.round(((samples - 1 - i) * (days - 1)) / (samples - 1)))));
  return out;
}

/** Running combined bank balance after each cleared transaction (date, then voucher order), last `max` points — keeps every peak and valley. */
type MoveRows = { opening: number; rows: { e: { date: string; voucherNo?: number }; delta: number; state: string }[] };
export function bankMovementSeries(funds: MoveRows[], today: string, max = 12): number[] {
  const start = funds.reduce((t, f) => t + f.opening, 0);
  const rows = funds.flatMap((f) => f.rows).filter((r) => r.state === "cleared" && r.e.date <= today)
    .sort((a, b) => a.e.date.localeCompare(b.e.date) || (a.e.voucherNo ?? 0) - (b.e.voucherNo ?? 0));
  if (!rows.length) return [start, start];
  let v = start; const out = [start];
  for (const r of rows) { v += r.delta; out.push(v); }
  return out.slice(-max);
}

/** Smooth SVG line through the values inside a w x h box, plus the end point and its direction (degrees) for an arrow head. Fritsch–Carlson monotone cubic spline: no overshoots, no fake dips or humps. */
export function smoothPath(values: number[], w: number, h: number, pad_ = 3): { d: string; end: { x: number; y: number; angle: number } | null } {
  if (values.length < 2) return { d: "", end: null };
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const X = (i: number) => pad_ + (i * (w - 2 * pad_)) / (values.length - 1);
  const Y = (v: number) => (span === 0 ? h / 2 : h - pad_ - ((v - min) / span) * (h - 2 * pad_));
  const P = values.map((v, i) => ({ x: X(i), y: Y(v) }));
  const n = P.length;
  const dx: number[] = new Array(n - 1);
  const s: number[] = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = P[i + 1]!.x - P[i]!.x;
    s[i] = dx[i] === 0 ? 0 : (P[i + 1]!.y - P[i]!.y) / dx[i]!;
  }
  const m: number[] = new Array(n).fill(0);
  m[0] = s[0]!;
  m[n - 1] = s[n - 2]!;
  for (let i = 1; i < n - 1; i++) {
    const a = s[i - 1]!, b = s[i]!;
    m[i] = a * b <= 0 ? 0 : (a + b) / 2;
  }
  for (let i = 0; i < n - 1; i++) {
    const si = s[i]!;
    if (si === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i]! / si, b = m[i + 1]! / si;
    const q = a * a + b * b;
    if (q > 9) { const t = 3 / Math.sqrt(q); m[i] = t * a * si; m[i + 1] = t * b * si; }
  }
  const f = (x: number) => x.toFixed(1);
  let d = `M${f(P[0]!.x)} ${f(P[0]!.y)}`;
  for (let i = 0; i < n - 1; i++) {
    const hh = dx[i]! / 3;
    d += ` C${f(P[i]!.x + hh)} ${f(P[i]!.y + m[i]! * hh)} ${f(P[i + 1]!.x - hh)} ${f(P[i + 1]!.y - m[i + 1]! * hh)} ${f(P[i + 1]!.x)} ${f(P[i + 1]!.y)}`;
  }
  const last = P[n - 1]!;
  return { d, end: { x: last.x, y: last.y, angle: (Math.atan2(m[n - 1]!, 1) * 180) / Math.PI } };
}
