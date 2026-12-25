import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Pagination } from "@/components/pagination";

function renderPage(page: number, totalItems: number) {
  const onPageChange = vi.fn<(page: number) => void>();
  render(<Pagination page={page} size={20} totalItems={totalItems} onPageChange={onPageChange} />);
  return onPageChange;
}

const previous = () => screen.getByRole("button", { name: "Previous page" });
const next = () => screen.getByRole("button", { name: "Next page" });

it.each([0, 1, 20])("is not there as long as %i items fit on one page", (totalItems) => {
  renderPage(0, totalItems);
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
});

it("shows what is on the first page and leads to the second", async () => {
  const onPageChange = renderPage(0, 45);
  expect(screen.getByText("1 to 20 of 45")).toBeVisible();
  expect(previous()).toBeDisabled();
  await userEvent.click(next());
  expect(onPageChange.mock.calls).toEqual([[1]]);
});

it("ends at the last item and leads back", async () => {
  const onPageChange = renderPage(2, 45);
  expect(screen.getByText("41 to 45 of 45")).toBeVisible();
  expect(next()).toBeDisabled();
  await userEvent.click(previous());
  expect(onPageChange.mock.calls).toEqual([[1]]);
});

it("leads back to the last page when a page does not exist any more", async () => {
  const onPageChange = renderPage(9, 45);
  expect(screen.getByText("0 of 45")).toBeVisible();
  expect(next()).toBeDisabled();
  await userEvent.click(previous());
  expect(onPageChange.mock.calls).toEqual([[2]]);
});
