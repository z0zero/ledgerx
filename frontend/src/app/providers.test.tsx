import { useQuery } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import { Providers } from "@/app/providers";
import { useSession } from "@/features/auth/session";
import { walletsQuery } from "@/lib/api/queries";
import { json, scriptFetch, sessionOf } from "@/test/scripted-fetch";

afterEach(cleanup);

function Page() {
  const { resetSandbox } = useSession();
  const { data } = useQuery(walletsQuery());
  return (
    <main tabIndex={-1}>
      <button onClick={() => void resetSandbox()}>Reset {data?.wallets[0]?.name}</button>
    </main>
  );
}

it("gives a page its session, its data and a place for messages", async () => {
  const wallets = json({ wallets: [{ id: "a", name: "Wallet A" }], totalBalance: 0 });
  scriptFetch({
    "POST /api/v1/auth/refresh": json(sessionOf("ana")),
    "GET /api/v1/wallets": wallets,
    "POST /api/v1/sandbox/reset": wallets,
  });
  render(
    <Providers openStartPage={() => Promise.resolve()}>
      <Page />
    </Providers>,
  );

  await userEvent.click(await screen.findByRole("button", { name: "Reset Wallet A" }));

  expect(await screen.findByText("The sandbox was reset")).toBeVisible();
  await waitFor(() => expect(screen.getByRole("main")).toHaveFocus());
});
