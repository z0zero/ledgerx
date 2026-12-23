import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { SegmentBar, SegmentLegend, type Segment } from "@/components/segment-bar/segment-bar";

it("is a single image for screen readers and names every segment under the mouse", () => {
  const segments = Array.from({ length: 50 }, (_, index): Segment => {
    const isFunded = index < 10;
    return {
      id: String(index),
      tone: isFunded ? "accent" : "neutral",
      label: isFunded ? "Funded" : "Declined",
    };
  });
  render(<SegmentBar segments={segments} label="10 of 50 requests are funded, 40 are declined" />);
  const bar = screen.getByRole("img", { name: "10 of 50 requests are funded, 40 are declined" });
  expect(within(bar).getAllByTitle("Funded")).toHaveLength(10);
  expect(within(bar).getAllByTitle("Declined")).toHaveLength(40);
});

it("explains the colors with words", () => {
  render(
    <SegmentLegend
      items={[
        { id: "funded", tone: "accent", label: "10 funded" },
        { id: "declined", tone: "neutral", label: "40 declined" },
      ]}
    />,
  );
  expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
    "10 funded",
    "40 declined",
  ]);
});
