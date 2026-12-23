/**
 * What a state means. A declined transfer is a warning, not a danger: refusing it was correct. Danger is reserved for work
 * that was rolled back, failed checks and unexpected errors. Accent marks what is in flight, replayed or just emphasized.
 */
export type Tone = "success" | "warning" | "danger" | "accent" | "neutral";

/** For marks that show a state by their color. */
export const fills: Record<Tone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  accent: "bg-indigo",
  neutral: "bg-idle",
};
