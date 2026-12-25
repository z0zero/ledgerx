import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it } from "vitest";
import { Unavailable } from "@/components/unavailable";
import { Toaster } from "@/components/ui/sonner";

it("leads to a page that exists and says why it is another one", async () => {
  const router = createMemoryRouter(
    [
      { path: "/playground", element: "Transfer preview" },
      { path: "/runs/7", element: <Unavailable what="simulation run" to="/playground" /> },
    ],
    { initialEntries: ["/runs/7"] },
  );
  render(
    <>
      <RouterProvider router={router} />
      <Toaster />
    </>,
  );

  expect(await screen.findByText("This simulation run is not available")).toBeVisible();
  expect(screen.getByText("Transfer preview")).toBeVisible();
  expect(router.state.historyAction).toBe("REPLACE");
});
