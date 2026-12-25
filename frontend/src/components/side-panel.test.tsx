import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/shell/app-shell";
import { SidePanel } from "@/components/side-panel";
import { ErrorState } from "@/components/states";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { stubMediaQueries } from "@/test/media-queries";

const WIDE = "(width >= 75rem)";

function Page() {
  const [openId, setOpenId] = useState<string>();
  const [hasRequests, setHasRequests] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  return (
    <>
      {hasRequests &&
        ["A", "B"].map((id) => (
          <button key={id} onClick={() => setOpenId(id)}>
            Show request {id}
          </button>
        ))}
      <button onClick={() => setHasRequests(false)}>Clear</button>
      {openId && (
        <SidePanel key={openId} title={`Request ${openId}`} onClose={() => setOpenId(undefined)}>
          <button>Copy request ID</button>
          {!isLoading && <ErrorState title="Not found" detail="" onRetry={() => setIsLoading(true)} />}
          <Select>
            <SelectTrigger aria-label="Format">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="json">JSON</SelectItem>
            </SelectContent>
          </Select>
        </SidePanel>
      )}
    </>
  );
}

function renderPage() {
  render(
    <MemoryRouter>
      <AppShell
        user={{ displayName: "Demo user", email: null, kind: "DEMO" }}
        onSignOut={vi.fn()}
        onResetSandbox={vi.fn()}
        onCreateAccount={vi.fn()}
        onSignIn={vi.fn()}
      >
        <Page />
      </AppShell>
    </MemoryRouter>,
  );
}

const trigger = (id: string) => screen.getByRole("button", { name: `Show request ${id}` });
const title = (id: string) => screen.queryByRole("heading", { name: `Request ${id}` });
const focused = () => document.activeElement as HTMLElement;

describe.each([
  { mode: "docked", role: "complementary", queries: [WIDE] },
  { mode: "as a sheet", role: "dialog", queries: [] },
])("SidePanel $mode", ({ role, queries }) => {
  it("is named by its title, which has the focus first", async () => {
    stubMediaQueries(...queries);
    renderPage();
    await userEvent.click(trigger("B"));
    expect(screen.getByRole(role, { name: "Request B" })).toBeVisible();
    expect(title("B")).toHaveFocus();
  });

  it.each(["{Escape}", "{Tab}{Escape}", "{Tab}{Enter}"])(
    "closes with %s and returns the focus",
    async (keys) => {
      stubMediaQueries(...queries);
      renderPage();
      await userEvent.click(trigger("B"));
      await userEvent.keyboard(keys);
      expect(title("B")).not.toBeInTheDocument();
      expect(trigger("B")).toHaveFocus();
    },
  );

  it("keeps the focus when its content is tried again", async () => {
    stubMediaQueries(...queries);
    renderPage();
    await userEvent.click(trigger("B"));
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole(role, { name: "Request B" })).toContainElement(focused());
    expect(focused()).toContainElement(screen.getByRole("button", { name: "Copy request ID" }));
  });

  it("stays open when Escape closes something inside it", async () => {
    stubMediaQueries(...queries);
    renderPage();
    await userEvent.click(trigger("B"));
    act(() => screen.getByRole("combobox", { name: "Format" }).focus());
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("option", { name: "JSON" })).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("option", { name: "JSON" })).not.toBeInTheDocument();
    expect(title("B")).toBeInTheDocument();
  });
});

describe("SidePanel next to the page", () => {
  it("does not take the focus away from somebody who works in the page", async () => {
    stubMediaQueries(WIDE);
    renderPage();
    await userEvent.click(trigger("B"));
    act(() => trigger("A").focus());
    await userEvent.keyboard("{Escape}");
    expect(title("B")).not.toBeInTheDocument();
    expect(trigger("A")).toHaveFocus();
  });

  it("closes with Escape while a tooltip is open somewhere else", async () => {
    stubMediaQueries(WIDE);
    renderPage();
    await userEvent.click(trigger("B"));
    await userEvent.hover(screen.getByRole("button", { name: "Sandbox" }));
    expect(await screen.findByRole("tooltip")).toBeInTheDocument();
    expect(title("B")).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(title("B")).not.toBeInTheDocument();
  });

  it("moves the focus to the title of the next item", async () => {
    stubMediaQueries(WIDE);
    renderPage();
    await userEvent.click(trigger("A"));
    await userEvent.click(trigger("B"));
    expect(title("A")).not.toBeInTheDocument();
    expect(title("B")).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(trigger("B")).toHaveFocus();
  });

  it("gives the focus to the page when the button that opened it has disappeared", async () => {
    stubMediaQueries(WIDE);
    renderPage();
    await userEvent.click(trigger("B"));
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    act(() => screen.getByRole("button", { name: "Close" }).focus());
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("main")).toHaveFocus();
  });

  it("becomes a sheet when the window gets narrow and still returns the focus", async () => {
    const setMediaQueries = stubMediaQueries(WIDE);
    renderPage();
    await userEvent.click(trigger("B"));
    setMediaQueries();
    expect(screen.getByRole("dialog", { name: "Request B" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    expect(trigger("B")).toHaveFocus();
  });
});
