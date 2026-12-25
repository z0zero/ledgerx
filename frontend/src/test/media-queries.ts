import { act } from "@testing-library/react";
import { vi } from "vitest";

/**
 * Says which media queries match, because the window of jsdom always has the size of a small laptop. The function that comes
 * back replaces them, like turning a tablet or resizing the window does.
 */
export function stubMediaQueries(...matching: string[]) {
  let current = matching;
  const listeners = new Set<() => void>();

  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return current.includes(query);
    },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }));

  return (...next: string[]) => {
    act(() => {
      current = next;
      listeners.forEach((listener) => listener());
    });
  };
}
