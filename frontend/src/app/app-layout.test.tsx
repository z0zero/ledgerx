import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it, vi } from "vitest";
import { AppLayout } from "@/app/app-layout";
import { PageStart } from "@/app/page-start";
import { SessionContext, type SessionAccess } from "@/features/auth/session";
import { ApiError } from "@/lib/api/client";
import type { UserProfile } from "@/lib/api/types";

const demoUser: UserProfile = { id: "1", displayName: "Demo user", email: null, kind: "DEMO" };
const ayu: UserProfile = { id: "2", displayName: "Ayu", email: "ayu@example.com", kind: "REGISTERED" };

function open(user: UserProfile, actions: Partial<SessionAccess> = {}) {
  const signOut = vi.fn(() => Promise.resolve());
  const session = { status: "signed-in", user, signOut, ...actions } as SessionAccess;
  const router = createMemoryRouter([
    {
      Component: PageStart,
      children: [
        { Component: AppLayout, children: [{ path: "/", element: <h1>Overview</h1> }] },
        { path: "/register", element: <main tabIndex={-1}>Create account</main> },
      ],
    },
  ]);
  render(
    <SessionContext value={session}>
      <RouterProvider router={router} />
    </SessionContext>,
  );
  return { signOut };
}

async function choose(entry: string) {
  // The one in the sidebar. The bar of the phone has another one, and jsdom does not know which of them is visible.
  await userEvent.click(screen.getByLabelText(/^Account: /, { selector: "[aria-haspopup=menu]" }));
  await userEvent.click(screen.getByRole("menuitem", { name: entry }));
}

const answer = (name: string) =>
  userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name }));

it("asks before a demo user leaves everything behind", async () => {
  const { signOut } = open(demoUser);

  await choose("Sign out");
  await answer("Cancel");
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(signOut).not.toHaveBeenCalled();

  await choose("Sign out");
  await answer("Sign out");
  expect(signOut).toHaveBeenCalledOnce();
});

it("lets somebody with an account sign out without a question, because nothing is lost", async () => {
  const { signOut } = open(ayu);
  await choose("Sign out");
  expect(signOut).toHaveBeenCalledOnce();
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
});

it("keeps the question open and says why when the sandbox was not reset", async () => {
  const detail = "A simulation is still running.";
  const refusal = { type: "", title: "Refused", status: 409, detail, instance: "", requestId: "req_1" };
  const resetSandbox = vi
    .fn<() => Promise<void>>()
    .mockRejectedValueOnce(new ApiError({ ...refusal, code: "SIMULATION_IN_PROGRESS" }))
    .mockResolvedValueOnce();
  open(demoUser, { resetSandbox });

  await choose("Reset sandbox");
  await answer("Reset sandbox");
  expect(await screen.findByRole("alert")).toHaveTextContent(detail);

  await answer("Reset sandbox");
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
});

it("starts at the top of a new page, also for the keyboard", async () => {
  const scrollTo = vi.fn();
  vi.stubGlobal("scrollTo", scrollTo);
  open(demoUser);
  expect(document.body).toHaveFocus();

  await choose("Create account");
  expect(screen.getByRole("main")).toHaveTextContent("Create account");
  expect(screen.getByRole("main")).toHaveFocus();
  expect(scrollTo).toHaveBeenCalledWith(0, 0);
});
