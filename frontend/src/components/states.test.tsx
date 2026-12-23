import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { ErrorState } from "@/components/states";

afterEach(cleanup);

it("leaves the keyboard next to the content that is tried again", async () => {
  const onRetry = vi.fn();
  render(
    <main tabIndex={-1}>
      <section aria-label="Journal" tabIndex={-1}>
        <ErrorState title="LedgerX is not responding" detail="It may still be starting." onRetry={onRetry} />
      </section>
    </main>,
  );

  await userEvent.click(screen.getByRole("button", { name: "Try again" }));

  expect(onRetry).toHaveBeenCalledOnce();
  expect(screen.getByRole("region", { name: "Journal" })).toHaveFocus();
});
