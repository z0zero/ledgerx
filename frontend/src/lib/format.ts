const NARROW_SPACE = "\u202f";
const MINUS = "\u2212";

function group(value: number, separator: string) {
  return Math.trunc(Math.abs(value))
    .toString()
    .replace(/\B(?=(\d{3})+$)/g, separator);
}

/** `Rp100.000`, the way amounts are written in Indonesia. */
export function formatRupiah(amount: number) {
  return `${amount < 0 ? MINUS : ""}Rp${group(amount, ".")}`;
}

/** An amount with an explicit direction, for example `+Rp100.000`. */
export function formatSignedRupiah(amount: number, direction: "IN" | "OUT") {
  return `${direction === "IN" ? "+" : MINUS}Rp${group(amount, ".")}`;
}

/** Digits that somebody typed or pasted, with or without separators. Null when there are none. */
export function parseRupiah(text: string) {
  const digits = text.replace(/\D/g, "");
  return digits === "" ? null : Number(digits);
}

/** Groups with a narrow space, because a dot would read as a decimal point next to English words. */
export function formatCount(value: number) {
  return `${value < 0 ? MINUS : ""}${group(value, NARROW_SPACE)}`;
}

/** `1 request`, `50 requests`. */
export function pluralize(count: number, singular: string, plural = `${singular}s`) {
  return `${formatCount(count)} ${count === 1 ? singular : plural}`;
}

/** `4.2 ms`, `42 ms`, `1.3 s`. */
export function formatDuration(milliseconds: number) {
  if (milliseconds >= 999.5) {
    return `${(milliseconds / 1000).toFixed(1)} s`;
  }
  return milliseconds > 0 && milliseconds < 9.95
    ? `${milliseconds.toFixed(1)} ms`
    : `${milliseconds.toFixed(0)} ms`;
}

/** `45 s`, `12 min`, `3 h 5 min`, `2 d 4 h`. */
export function formatUptime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (minutes === 0) {
    return `${Math.floor(seconds)} s`;
  }
  if (hours === 0) {
    return `${minutes} min`;
  }
  return days === 0 ? `${hours} h ${minutes % 60} min` : `${days} d ${hours % 24} h`;
}

/** `0%`, `0.4%`, `12%`. A share that is not zero never reads as `0%`. */
export function formatShare(share: number) {
  const percent = share * 100;
  if (percent > 0 && percent < 0.1) {
    return "<0.1%";
  }
  return percent > 0 && percent < 10 ? `${Number(percent.toFixed(1))}%` : `${percent.toFixed(0)}%`;
}

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const clockWithSeconds = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const dayAndYear = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** `09:02` today, `23 Dec, 09:02` earlier this year, `23 Dec 2025, 09:02` before that. Local time. */
export function formatTime(instant: string, now = new Date()) {
  const date = new Date(instant);
  if (date.toDateString() === now.toDateString()) {
    return clock.format(date);
  }
  const format = date.getFullYear() === now.getFullYear() ? day : dayAndYear;
  return `${format.format(date)}, ${clock.format(date)}`;
}

/** `09:02:41`, for what changes within a minute. Local time. */
export function formatClock(instant: string) {
  return clockWithSeconds.format(new Date(instant));
}

/** `23 Dec 2026, 09:02:41`, for details and tooltips. Local time. */
export function formatTimestamp(instant: string) {
  const date = new Date(instant);
  return `${dayAndYear.format(date)}, ${clockWithSeconds.format(date)}`;
}
