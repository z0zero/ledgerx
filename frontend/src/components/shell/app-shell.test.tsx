import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { AccountUser } from "@/components/shell/account-entries";
import { AppShell } from "@/components/shell/app-shell";
import { TopBar } from "@/components/shell/phone-bars";
import { Sidebar } from "@/components/shell/sidebar";
import { stubMediaQueries } from "@/test/media-queries";

const demo: AccountUser = { displayName: "Demo user", email: null, kind: "DEMO" };
const registered: AccountUser = { displayName: "Ayu Lestari", email: "ayu@example.com", kind: "REGISTERED" };

function newActions() {
  return { onSignOut: vi.fn(), onResetSandbox: vi.fn(), onCreateAccount: vi.fn(), onSignIn: vi.fn() };
}

function renderRouted(children: ReactNode) {
  render(<MemoryRouter>{children}</MemoryRouter>);
}

describe.each([
  { place: "sidebar", Bar: Sidebar, menu: "menu", entry: "menuitem" },
  { place: "bar of the phone", Bar: TopBar, menu: "dialog", entry: "button" },
])("account menu in the $place", ({ Bar, menu, entry }) => {
  async function openMenu(user: AccountUser, actions = newActions()) {
    renderRouted(<Bar user={user} actions={actions} />);
    await userEvent.click(screen.getByRole("button", { name: `Account: ${user.displayName}` }));
    return within(screen.getByRole(menu));
  }

  it.each([
    { user: demo, entries: ["Create account", "Sign in", "Reset sandbox", "Sign out"] },
    { user: registered, entries: ["Reset sandbox", "Sign out"] },
  ])("offers $entries to a $user.kind user", async ({ user, entries }) => {
    const opened = await openMenu(user);
    expect(opened.getAllByRole(entry).map((item) => item.textContent)).toEqual(entries);
    if (user.email) {
      expect(opened.getByText(user.email)).toBeVisible();
    }
  });

  it.each([
    ["Create account", "onCreateAccount"],
    ["Sign in", "onSignIn"],
    ["Reset sandbox", "onResetSandbox"],
    ["Sign out", "onSignOut"],
  ])("calls the right action for %s and closes", async (label, action) => {
    const actions = newActions();
    const opened = await openMenu(demo, actions);
    await userEvent.click(opened.getByRole(entry, { name: label }));
    const called = Object.entries(actions).filter(([, handler]) => handler.mock.calls.length > 0);
    expect(called.map(([name]) => name)).toEqual([action]);
    expect(screen.queryByRole(menu)).not.toBeInTheDocument();
  });
});

it("only opens names as tooltips where the sidebar has room for nothing but icons", async () => {
  const setMediaQueries = stubMediaQueries("(width < 64rem)");
  renderRouted(<Sidebar user={demo} actions={newActions()} />);
  await userEvent.hover(screen.getByRole("link", { name: "Wallets" }));
  expect(await screen.findByRole("tooltip")).toHaveTextContent("Wallets");
  setMediaQueries();
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
});

it("lets keyboard users skip the navigation", async () => {
  renderRouted(
    <AppShell user={demo} {...newActions()}>
      <h1>Overview</h1>
    </AppShell>,
  );
  await userEvent.tab();
  expect(screen.getByRole("link", { name: "Skip to content" })).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  expect(screen.getByRole("main")).toHaveFocus();
});
