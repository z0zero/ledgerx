import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSteadyPage } from "@/components/shell/use-steady-page";

const main = document.createElement("main");
const row = main.appendChild(document.createElement("button"));
const dock = document.createElement("div");

/** jsdom has no layout. This is how far down the row is on the page, and how far the page is scrolled. */
let offset = 0;
let scrollY = 0;

beforeEach(() => {
  vi.spyOn(window, "scrollY", "get").mockImplementation(() => scrollY);
  vi.stubGlobal("scrollTo", (_: number, y: number) => {
    scrollY = Math.max(0, y);
  });
  const rect = row.getBoundingClientRect();
  vi.spyOn(row, "getBoundingClientRect").mockImplementation(() =>
    Object.assign({}, rect, { top: offset - scrollY, bottom: offset - scrollY + 40 }),
  );
  document.body.replaceChildren(main, dock);
  renderHook(() => useSteadyPage({ current: main }, dock));
});

afterEach(() => {
  dock.replaceChildren();
  vi.restoreAllMocks();
});

/** The page moves its content after the shell has been told, like the transition in a browser does. */
async function change(action: () => void, nextOffset: number) {
  action();
  await Promise.resolve();
  offset = nextOffset;
}

async function openPanel(nextOffset: number) {
  row.click();
  await change(() => dock.append("Details"), nextOffset);
}

const closePanel = (nextOffset: number) => change(() => dock.replaceChildren(), nextOffset);

it("keeps the pressed row in place while a panel docks, and leads back afterwards", async () => {
  offset = 1400;
  scrollY = 900;
  await openPanel(1250);
  await vi.waitFor(() => expect(scrollY).toBe(750));
  await closePanel(1400);
  await vi.waitFor(() => expect(scrollY).toBe(900));
});

it("follows the row down when everything above it gets longer", async () => {
  offset = 1400;
  scrollY = 900;
  await openPanel(1750);
  await vi.waitFor(() => expect(scrollY).toBe(1250));
  await closePanel(1400);
  await vi.waitFor(() => expect(scrollY).toBe(900));
});

it("follows the row until the panel has docked, however long a slow computer takes", async () => {
  const docking = [{ transitionProperty: "--docked" }] as unknown as Animation[];
  const animations = vi.spyOn(document, "getAnimations").mockReturnValue(docking);
  offset = 1400;
  scrollY = 900;
  await openPanel(1300);
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(scrollY).toBe(800);
  offset = 1250;
  await vi.waitFor(() => expect(scrollY).toBe(750));

  animations.mockReturnValue([]);
  await new Promise((resolve) => setTimeout(resolve, 50));
  offset = 1200;
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(scrollY).toBe(750);
});

it("leads back to exactly the same place in spite of rounded positions", async () => {
  offset = 1400;
  scrollY = 900;
  await openPanel(1250);
  await vi.waitFor(() => expect(scrollY).toBe(750));
  await closePanel(1401.4);
  await vi.waitFor(() => expect(scrollY).toBe(900));
});

it("does not follow a row that nobody sees", async () => {
  offset = 1400;
  scrollY = 900;
  row.click();
  scrollY = 0;
  await change(() => dock.append("Details"), 1250);
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(scrollY).toBe(0);
});

it("does not scroll a page that was at its top", async () => {
  offset = 700;
  scrollY = 0;
  await openPanel(600);
  await closePanel(700);
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(scrollY).toBe(0);
});

it("stays where somebody has scrolled in the meantime", async () => {
  offset = 1400;
  scrollY = 900;
  await openPanel(1250);
  await vi.waitFor(() => expect(scrollY).toBe(750));
  scrollY = 950;
  await closePanel(1400);
  await vi.waitFor(() => expect(scrollY).toBe(1100));
});
