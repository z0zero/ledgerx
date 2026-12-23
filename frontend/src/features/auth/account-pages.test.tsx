import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { Component as RegisterPage } from "@/features/auth/register-page";
import { SessionContext, type SessionAccess } from "@/features/auth/session";
import { Component as SignInPage } from "@/features/auth/sign-in-page";
import { ApiError } from "@/lib/api/client";
import { createQueryClient } from "@/lib/api/query-client";
import type { ErrorCode, UserProfile } from "@/lib/api/types";

const demoUser: UserProfile = { id: "1", displayName: "Demo user", email: null, kind: "DEMO" };
const ayu: UserProfile = { id: "2", displayName: "Ayu", email: "ayu@example.com", kind: "REGISTERED" };

const signedOut = { status: "signed-out", user: null, expired: false } as const;
const signedIn = (user: UserProfile) => ({ status: "signed-in", user }) as const;

function visit(path: "/sign-in" | "/register", session: Partial<SessionAccess> = {}) {
  const access = {
    ...signedOut,
    demoAvailable: true,
    signIn: vi.fn(),
    register: vi.fn(),
    continueAsDemo: vi.fn(),
    signOut: vi.fn(),
    resetSandbox: vi.fn(),
    ...session,
  } as SessionAccess;
  const router = createMemoryRouter(
    [
      { path: "/", element: <h1>Overview</h1> },
      { path: "/sign-in", Component: SignInPage },
      { path: "/register", Component: RegisterPage },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <SessionContext value={access}>
        <RouterProvider router={router} />
      </SessionContext>
    </QueryClientProvider>,
  );
}

const refuse = (code: ErrorCode, detail: string, headers?: Headers) => () =>
  Promise.reject(
    new ApiError(
      { type: "", title: "Refused", status: 400, detail, instance: "", code, requestId: "req_1" },
      headers,
    ),
  );

const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const email = () => screen.getByRole("textbox", { name: "Email" });
const password = () => screen.getByLabelText("Password");
const demoButton = () => screen.queryByRole("button", { name: "Continue with a demo session" });

describe.each(["/sign-in", "/register"] as const)("%s", (path) => {
  it("is of no use to somebody who has signed in", () => {
    visit(path, signedIn(ayu));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Overview");
  });

  it("is open to demo users", () => {
    visit(path, signedIn(demoUser));
    expect(password()).toBeVisible();
    expect(demoButton()).toBeVisible();
  });

  it("does not mention demo sessions when there are none", () => {
    visit(path, { demoAvailable: false });
    expect(password()).toBeVisible();
    expect(demoButton()).not.toBeInTheDocument();
  });

  it("says why no demo session starts and when to try again", async () => {
    visit(path, {
      continueAsDemo: refuse("RATE_LIMITED", "Too many demo sessions.", new Headers({ "Retry-After": "90" })),
    });
    await press("Continue with a demo session");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many demo sessions. The next attempt is possible in 2 minutes.",
    );
  });
});

describe("the way out of a demo session", () => {
  const fate = /^Your demo wallets stay behind/;

  it.each(["/sign-in", "/register"] as const)("tells on %s what happens to the demo wallets", (path) => {
    visit(path, signedIn(demoUser));
    expect(screen.getByText(fate)).toBeVisible();
  });

  it.each(["/sign-in", "/register"] as const)("says nothing on %s to somebody who has none", (path) => {
    visit(path);
    expect(screen.queryByText(fate)).not.toBeInTheDocument();
  });
});

describe("signing in", () => {
  it("keeps what was typed after wrong credentials", async () => {
    visit("/sign-in", { signIn: refuse("INVALID_CREDENTIALS", "The password is not correct.") });
    await userEvent.type(email(), "ayu@example.com");
    await userEvent.type(password(), "wrong{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent("The password is not correct.");
    expect(email()).toHaveValue("ayu@example.com");
    expect(password()).toHaveValue("wrong");
  });

  it("explains itself only to somebody whose session has ended", () => {
    visit("/sign-in", { ...signedOut, expired: true });
    expect(screen.getByText(/^Your session has ended\./)).toBeVisible();
  });

  it("can show the password", async () => {
    visit("/sign-in");
    await userEvent.type(password(), "correct horse");
    await press("Show password");
    expect(password()).toHaveAttribute("type", "text");
    expect(password()).toHaveValue("correct horse");

    await press("Hide password");
    expect(password()).toHaveAttribute("type", "password");
  });
});

describe("creating an account", () => {
  it("points to an email address that is taken", async () => {
    const detail = "An account with this email address already exists.";
    visit("/register", { register: refuse("EMAIL_ALREADY_REGISTERED", detail) });
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Ayu");
    await userEvent.type(email(), "ayu@example.com");
    await userEvent.type(password(), "correct horse{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent(detail);
    expect(email()).toHaveAccessibleDescription(detail);
    expect(email()).toHaveFocus();
  });
});
