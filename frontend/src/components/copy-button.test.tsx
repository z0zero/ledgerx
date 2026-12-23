import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CopyButton } from "@/components/copy-button";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

async function copyWith(clipboard: Pick<Clipboard, "writeText"> | undefined) {
  vi.stubGlobal("navigator", { clipboard });
  render(<CopyButton value="req_9f72b1" label="Copy request ID" />);
  fireEvent.click(screen.getByRole("button", { name: "Copy request ID" }));
  await act(() => vi.advanceTimersByTimeAsync(0));
}

it("copies the value and says so for a moment", async () => {
  const writeText = vi.fn(() => Promise.resolve());
  await copyWith({ writeText });
  expect(writeText.mock.calls).toEqual([["req_9f72b1"]]);
  expect(screen.getByRole("status")).toHaveTextContent("Copied");

  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});

it.each([
  ["refuses", { writeText: () => Promise.reject(new DOMException("Denied", "NotAllowedError")) }],
  ["does not exist", undefined],
])("admits that nothing was copied when the clipboard %s", async (_, clipboard) => {
  await copyWith(clipboard);
  expect(screen.getByRole("status")).toHaveTextContent("Copying failed");
});
