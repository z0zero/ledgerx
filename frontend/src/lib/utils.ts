import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** The names the theme adds. Without them, `text-title` would be mistaken for a color and dropped next to one. */
const theme = {
  text: [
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
    "code",
  ],
  spacing: [
    "sidebar",
    "page-top",
    "page-start",
    "page-end",
    "card",
    "button",
    "inset",
    "panel",
    "dock",
    "touch",
  ],
  radius: ["card", "control"],
};

const mergeClasses = extendTailwindMerge({ extend: { theme } });

export function cn(...inputs: ClassValue[]) {
  return mergeClasses(clsx(inputs));
}
