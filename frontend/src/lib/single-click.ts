import type { MouseEvent } from "react";

/**
 * For a button that appears where another one was just pressed. The second click of a double click is not meant for it. Clicks
 * without a pointer, from a keyboard or a screen reader, always count.
 */
export function onSingleClick(action: () => void) {
  return ({ detail: clicks }: MouseEvent) => {
    if (clicks < 2) {
      action();
    }
  };
}
