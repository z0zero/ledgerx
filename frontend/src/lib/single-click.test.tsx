import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { onSingleClick } from "@/lib/single-click";

it.each([
  ["a key", 0, 1],
  ["a click", 1, 1],
  ["the second click of a double click", 2, 0],
])("counts %s as it should", (_, detail, times) => {
  const action = vi.fn();
  render(<button onClick={onSingleClick(action)}>New transfer</button>);

  fireEvent.click(screen.getByRole("button"), { detail });

  expect(action).toHaveBeenCalledTimes(times);
});
