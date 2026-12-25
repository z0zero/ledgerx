import { createContext } from "react";

/** The place next to the page where a side panel is shown on wide screens. Null until the shell is on the screen. */
export const DockContext = createContext<HTMLElement | null>(null);
