/**
 * Synthetic science data behind /science: station climate series, repeated experiment measurements
 * and random samples from common distributions. Pure functions, no Workers APIs, so they unit-test
 * directly. Like the market model, everything is cheap closed-form math on mulberry32 numbers.
 */
import { mulberry32 } from "./sim";
import { DAY, hash01, isoDate, strHash, type World } from "./markets";

const round = (x: number, decimals: number) => {
  const f = 10 ** decimals;
  return Math.round(x * f) / f;
};
const smooth = (f: number) => f * f * (3 - 2 * f);

// ---------------------------------------------------------------------------------------------
// Climate
// ---------------------------------------------------------------------------------------------

export type Metric = "temp" | "humidity" | "co2";
export const METRICS: readonly Metric[] = ["temp", "humidity", "co2"];
export const UNITS: Record<Metric, string> = { temp: "°C", humidity: "%", co2: "ppm" };

/** How far daily weather strays from the seasonal normal (about one standard deviation). */
const WEATHER: Record<Metric, number> = { temp: 1.8, humidity: 7, co2: 1.5 };

/** Seasonal normal as [mean, amplitude, day of year at the peak]. */
type Season = readonly [mean: number, amp: number, peakDoy: number];

interface Station {
  name: string;
  temp: Season;
  humidity: Season;
  /** ppm above the global background: cities run higher than coastal sites. */
  co2Offset: number;
}

// Normals are rounded from public climatology for each city; the daily values are synthetic.
export const STATIONS: Record<string, Station> = {
  BKK: { name: "Bangkok", temp: [28.9, 1.8, 110], humidity: [73, 7, 260], co2Offset: 12 },
  CNX: { name: "Chiang Mai", temp: [26.2, 3.8, 105], humidity: [70, 13, 250], co2Offset: 7 },
  HKT: { name: "Phuket", temp: [28.2, 0.9, 100], humidity: [78, 5, 260], co2Offset: 3 },
  KKC: { name: "Khon Kaen", temp: [27.3, 3.4, 105], humidity: [70, 11, 255], co2Offset: 5 },
  SIN: { name: "Singapore", temp: [27.7, 0.9, 140], humidity: [83, 3, 340], co2Offset: 9 },
  TYO: { name: "Tokyo", temp: [16.4, 10.4, 215], humidity: [66, 12, 200], co2Offset: 10 },
  LON: { name: "London", temp: [11.6, 6.9, 200], humidity: [76, 8, 0], co2Offset: 8 },
  NYC: { name: "New York", temp: [13.1, 11.5, 203], humidity: [63, 5, 230], co2Offset: 10 },
};

export const CLIMATE_DAYS = 30;
export const CLIMATE_MONTHS = 12;

/** Day of year (0-based) of a UTC timestamp. */
function dayOfYear(t: number): number {
  const year = new Date(t).getUTCFullYear();
  return (t - Date.UTC(year, 0, 1)) / DAY;
}

/** The climate normal for a station and metric on a date, before weather. */
function normal(st: Station, metric: Metric, t: number): number {
  const doy = dayOfYear(t);
  const wave = (s: Season) => s[0] + s[1] * Math.cos((2 * Math.PI * (doy - s[2])) / 365.25);
  if (metric === "temp") return wave(st.temp);
  if (metric === "humidity") return wave(st.humidity);
  // Background CO2: ~425.6 ppm at the start of 2026, +2.4 ppm a year, a +-3 ppm cycle peaking in May.
  const years = (t - Date.UTC(2026, 0, 1)) / (365.25 * DAY);
  return 425.6 + 2.4 * years + 3 * Math.cos((2 * Math.PI * (doy - 135)) / 365.25) + st.co2Offset;
}

/** Weather in [-1, 1]: drifts over ~4 days with a little day-to-day jitter, so lines look like weather, not static. */
function weather(key: number, day: number): number {
  const u = day / 4;
  const i = Math.floor(u);
  const a = hash01(key, i, 900);
  const b = hash01(key, i + 1, 900);
  return 0.75 * (2 * (a + (b - a) * smooth(u - i)) - 1) + 0.25 * (2 * hash01(key, day, 901) - 1);
}

const clampMetric = (metric: Metric, v: number) => (metric === "humidity" ? Math.min(100, Math.max(5, v)) : v);

export interface Point { t: string; value: number }

/**
 * agg=day: the last 30 complete days, oldest first. agg=month: the last 12 complete months.
 * A monthly value is the month's modeled mean (normal at mid-month plus a small anomaly), not an
 * average of 30 daily values, so it stays one computation per point.
 */
export function climate(code: string, metric: Metric, agg: "day" | "month", w: World): Point[] {
  const st = STATIONS[code]!;
  const key = w.seed ^ strHash(code) ^ strHash(metric);
  const out: Point[] = [];
  if (agg === "day") {
    const today = Math.floor(w.now / DAY);
    for (let d = today - CLIMATE_DAYS; d < today; d++) {
      const t = d * DAY;
      const v = normal(st, metric, t + DAY / 2) + WEATHER[metric] * weather(key, d);
      out.push({ t: isoDate(t), value: round(clampMetric(metric, v), 1) });
    }
    return out;
  }
  const now = new Date(w.now);
  for (let m = CLIMATE_MONTHS; m >= 1; m--) {
    const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, 1);
    const index = Math.floor(start / DAY);
    // Monthly anomalies are smaller than daily weather because a month averages it out.
    const v = normal(st, metric, start + 14 * DAY) + 0.35 * WEATHER[metric] * (2 * hash01(key, index, 902) - 1);
    out.push({ t: isoDate(start).slice(0, 7), value: round(clampMetric(metric, v), 1) });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Experiments
// ---------------------------------------------------------------------------------------------

interface Quantity {
  name: string;
  unit: string;
  /** The true mean is drawn from this range once per experiment id. */
  mean: readonly [number, number];
  /** Coefficient of variation: run-to-run std as a fraction of the mean. */
  cv: number;
  /** Instrument resolution: values print with this many decimals. */
  decimals: number;
}

const QUANTITIES: readonly Quantity[] = [
  { name: "dissolved oxygen", unit: "mg/L", mean: [3, 9], cv: 0.06, decimals: 1 },
  { name: "reaction temperature", unit: "°C", mean: [20, 80], cv: 0.02, decimals: 1 },
  { name: "acidity", unit: "pH", mean: [5.5, 8.5], cv: 0.01, decimals: 2 },
  { name: "glucose", unit: "mmol/L", mean: [4, 8], cv: 0.05, decimals: 2 },
  { name: "response time", unit: "ms", mean: [80, 400], cv: 0.12, decimals: 0 },
  { name: "pressure", unit: "kPa", mean: [95, 105], cv: 0.005, decimals: 1 },
  { name: "wavelength", unit: "nm", mean: [400, 700], cv: 0.003, decimals: 1 },
];

/** 1,000 runs is enough to watch the CI shrink ~10x from runs=10, and costs ~1,000 Box-Muller draws. */
export const MAX_RUNS = 1000;
/** A standard deviation needs at least two runs. */
export const MIN_RUNS = 2;

/** Two-sided 95 % Student t critical values for df = 1..30. */
const T95 = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131,
  2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042,
];

/**
 * t(0.975, df). Table up to 30, then the Cornish-Fisher expansion around z = 1.959964, which is
 * within 1e-4 of the exact value from df = 30 on.
 */
export function tCritical95(df: number): number {
  if (df <= 30) return T95[df - 1]!;
  const z = 1.959964;
  const z3 = z ** 3, z5 = z ** 5, z7 = z ** 7;
  return z + (z3 + z) / (4 * df) + (5 * z5 + 16 * z3 + 3 * z) / (96 * df ** 2) + (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * df ** 3);
}

/**
 * Mean, sample std (n - 1) and the t-based 95 % confidence interval of the mean. Computed from the
 * rounded values the response carries, so a client recomputing them gets the same numbers.
 */
export function summarize(values: readonly number[], decimals: number) {
  const n = values.length;
  const mean = values.reduce((s, v) => s + v, 0) / n;
  const std = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1));
  const half = (tCritical95(n - 1) * std) / Math.sqrt(n);
  return { mean: round(mean, decimals), std: round(std, decimals), ci95: [round(mean - half, decimals), round(mean + half, decimals)] as [number, number] };
}

/** Box-Muller: standard normal draws, two per pair of uniforms. Consumes `r` in order, so prefixes are stable. */
function normals(r: () => number, n: number): number[] {
  const out: number[] = [];
  while (out.length < n) {
    const radius = Math.sqrt(-2 * Math.log(1 - r())); // 1 - r() is in (0, 1], so log never sees 0
    const angle = 2 * Math.PI * r();
    out.push(radius * Math.cos(angle));
    if (out.length < n) out.push(radius * Math.sin(angle));
  }
  return out;
}

/**
 * Measurements of one experiment. The id picks what is measured and its true mean; the runs come
 * from one sequential mulberry32 stream, so runs=20 starts with the same 10 values as runs=10 and
 * the CI visibly narrows as runs grow.
 */
export function experiment(id: string, seed: number, runs: number) {
  const r = mulberry32(strHash(id) ^ seed);
  const q = QUANTITIES[Math.floor(r() * QUANTITIES.length)]!;
  const mean = q.mean[0] + r() * (q.mean[1] - q.mean[0]);
  const std = mean * q.cv;
  const values = normals(r, runs).map((z) => round(mean + std * z, q.decimals));
  return { id, quantity: q.name, unit: q.unit, runs, values, ...summarize(values, q.decimals + 1) };
}

// ---------------------------------------------------------------------------------------------
// Distributions
// ---------------------------------------------------------------------------------------------

export type Distribution =
  | { type: "normal"; mu: number; sigma: number }
  | { type: "exponential"; rate: number }
  | { type: "poisson"; lambda: number }
  | { type: "binomial"; trials: number; p: number };

export const DISTRIBUTION_TYPES = ["normal", "exponential", "poisson", "binomial"] as const;

/**
 * Most samples per request. The Docs offered 10,000, but measured in Node (generate + JSON) that took
 * ~2.1 ms warm and ~7.5 ms on a first call, most of the 10 ms limit. At 2,000: normal ~0.4 ms warm,
 * and the slowest types (poisson lambda=100, binomial trials=100, which walk up to 100 CDF steps per
 * sample) ~1 ms warm. 2,000 samples still draw a smooth histogram.
 */
export const MAX_SAMPLES = 2000;
/** Poisson and binomial walk their CDF one step per unit, so these bound the steps per sample. */
export const MAX_LAMBDA = 100;
export const MAX_TRIALS = 100;

/** Poisson by CDF inversion: one uniform per sample, ~lambda multiply-adds. */
function poisson(r: () => number, lambda: number): number {
  const u = r();
  let k = 0;
  let p = Math.exp(-lambda);
  let cdf = p;
  // The step cap guards against float rounding leaving cdf a hair under u forever.
  while (u > cdf && k < 10 * lambda + 50) {
    k++;
    p *= lambda / k;
    cdf += p;
  }
  return k;
}

/**
 * Binomial by CDF inversion. For p > 0.5 it counts failures instead, so (1 - p)^trials never
 * underflows to 0 (which would stall the walk).
 */
function binomial(r: () => number, trials: number, p: number): number {
  if (p > 0.5) return trials - binomial(r, trials, 1 - p);
  const q = 1 - p;
  const u = r();
  let k = 0;
  let pk = q ** trials;
  let cdf = pk;
  while (u > cdf && k < trials) {
    pk *= ((trials - k) / (k + 1)) * (p / q);
    k++;
    cdf += pk;
  }
  return k;
}

/** n samples; same seed gives the same samples. Continuous values keep 4 decimals to keep the JSON small. */
export function sample(d: Distribution, n: number, seed: number): number[] {
  const r = mulberry32(seed ^ 0x5eed);
  switch (d.type) {
    case "normal":
      return normals(r, n).map((z) => round(d.mu + d.sigma * z, 4));
    case "exponential":
      return Array.from({ length: n }, () => round(-Math.log(1 - r()) / d.rate, 4));
    case "poisson":
      return Array.from({ length: n }, () => poisson(r, d.lambda));
    case "binomial":
      return Array.from({ length: n }, () => binomial(r, d.trials, d.p));
  }
}
