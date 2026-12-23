import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** The type scale of the theme. Without it, `text-title` would be mistaken for a color and dropped next to one. */
const textSizes = [
  "balance",
  "title",
  "kpi",
  "panel-title",
  "section",
  "brand",
  "lead",
  "subtitle",
  "body",
  "label",
  "small",
  "overline",
];

const mergeClasses = extendTailwindMerge({ extend: { theme: { text: textSizes } } });

export function cn(...inputs: ClassValue[]) {
  return mergeClasses(clsx(inputs));
}
