import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

it("closes off the page while the list is open and returns to it with the choice", async () => {
  const user = userEvent.setup();
  const handleChange = vi.fn();
  const { container: page } = render(
    <Select defaultValue="concurrent" onValueChange={handleChange}>
      <SelectTrigger aria-label="Scenario">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="normal">Normal transfer</SelectItem>
        <SelectItem value="concurrent">Concurrent transfers</SelectItem>
      </SelectContent>
    </Select>,
  );
  const trigger = screen.getByRole("combobox", { name: "Scenario" });
  expect(page).not.toHaveAttribute("inert");

  trigger.focus();
  await user.keyboard("{Enter}");
  const chosen = screen.getByRole("option", { name: "Concurrent transfers" });
  expect(chosen).toHaveFocus();
  expect(page).toHaveAttribute("inert");
  expect(chosen.closest("[inert]")).toBeNull();

  await user.keyboard("{ArrowUp}{Enter}");
  expect(handleChange).toHaveBeenCalledExactlyOnceWith("normal");
  expect(page).not.toHaveAttribute("inert");
  expect(trigger).toHaveTextContent("Normal transfer");
  expect(trigger).toHaveFocus();
});
