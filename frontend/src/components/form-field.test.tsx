import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { FormField, MoneyField, StepperField } from "@/components/form-field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

it("names and describes controls that are not inputs", async () => {
  render(
    <FormField label="Request key" hint="A repeated key is not charged twice">
      {(ids) => (
        <RadioGroup {...ids} defaultValue="unique">
          <RadioGroupItem value="unique">Unique key</RadioGroupItem>
          <RadioGroupItem value="shared">Shared key</RadioGroupItem>
        </RadioGroup>
      )}
    </FormField>,
  );
  const group = screen.getByRole("radiogroup", { name: "Request key" });
  expect(group).toHaveAccessibleDescription("A repeated key is not charged twice");
  await userEvent.click(screen.getByText("Shared key"));
  expect(screen.getByRole("radio", { name: "Shared key" })).toBeChecked();
});

describe("MoneyField", () => {
  function renderField(initial: number | null) {
    const onChange = vi.fn<(value: number | null) => void>();
    function Form() {
      const [amount, setAmount] = useState(initial);
      return (
        <>
          <MoneyField
            label="Amount"
            value={amount}
            onChange={(next) => {
              onChange(next);
              setAmount(next);
            }}
          />
          <button onClick={() => setAmount(100_000)}>Reset defaults</button>
        </>
      );
    }
    render(<Form />);
    return { field: screen.getByRole<HTMLInputElement>("textbox", { name: "Amount" }), onChange };
  }

  /** Puts the caret where the mark is in a text like `1|.000`. */
  function placeCaret(field: HTMLInputElement, marked: string) {
    const caret = marked.indexOf("|");
    act(() => field.focus());
    field.setSelectionRange(caret, caret);
  }

  function withCaret({ value, selectionStart }: HTMLInputElement) {
    const caret = selectionStart ?? 0;
    return `${value.slice(0, caret)}|${value.slice(caret)}`;
  }

  it("groups the digits while they are typed and passes on a number", async () => {
    const { field, onChange } = renderField(null);
    await userEvent.type(field, "1250000");
    expect(withCaret(field)).toBe("1.250.000|");
    expect(onChange.mock.calls.flat()).toEqual([1, 12, 125, 1_250, 12_500, 125_000, 1_250_000]);
  });

  it.each([
    ["types in the middle", "1|.000", "2", "12|.000", 12_000],
    ["types across a new dot", "1|00.000", "5", "1.5|00.000", 1_500_000],
    ["types several digits", "1|.000", "25", "125|.000", 125_000],
    ["deletes a digit", "1.25|0.000", "{Backspace}", "12|0.000", 120_000],
    ["deletes the digit before a dot", "1.|250.000", "{Backspace}", "|250.000", 250_000],
    ["deletes the digit after a dot", "1|.250.000", "{Delete}", "1|50.000", 150_000],
    ["deletes the last digit", "5|", "{Backspace}", "|", null],
  ])("%s and keeps the caret", async (_, before, keys, after, amount) => {
    const { field, onChange } = renderField(Number(before.replace(/\D/g, "")));
    placeCaret(field, before);
    await userEvent.keyboard(keys);
    expect(withCaret(field)).toBe(after);
    expect(onChange).toHaveBeenLastCalledWith(amount);
  });

  it.each([
    ["Rp 1.250.000", "1.250.000|"],
    ["Rp1.250.000,00", "1.250.000|"],
    ["IDR 75,000", "75.000|"],
    ["Wallet A", "|"],
  ])("takes the amount from the pasted text %s", async (text, after) => {
    const { field } = renderField(null);
    await userEvent.click(field);
    await userEvent.paste(text);
    expect(withCaret(field)).toBe(after);
  });

  it("pastes over the selection", async () => {
    const { field, onChange } = renderField(1_250_000);
    act(() => field.focus());
    field.setSelectionRange(2, 5);
    await userEvent.paste("7");
    expect(withCaret(field)).toBe("17|.000");
    expect(onChange).toHaveBeenLastCalledWith(17_000);
  });

  it("keeps showing its value when the form does not accept another one", async () => {
    render(<MoneyField label="Amount" value={25_000} onChange={() => {}} />);
    const field = screen.getByRole("textbox", { name: "Amount" });
    await userEvent.type(field, "0");
    expect(field).toHaveValue("25.000");
    for (const attempt of ["first", "second"]) {
      await userEvent.paste("99000");
      expect(field, attempt).toHaveValue("25.000");
    }
  });

  it("follows a value that was changed from outside", async () => {
    const { field } = renderField(null);
    await userEvent.type(field, "5");
    await userEvent.click(screen.getByRole("button", { name: "Reset defaults" }));
    expect(field).toHaveValue("100.000");
  });

  it("describes itself with the error instead of the hint", () => {
    const { rerender } = render(
      <MoneyField label="Amount" hint="Up to Rp100.000" value={5} onChange={vi.fn()} />,
    );
    const field = screen.getByRole("textbox", { name: "Amount" });
    expect(field).toBeValid();
    expect(field).toHaveAccessibleDescription("Up to Rp100.000");

    rerender(
      <MoneyField
        label="Amount"
        hint="Up to Rp100.000"
        error="Enter an amount"
        value={null}
        onChange={vi.fn()}
      />,
    );
    expect(field).toBeInvalid();
    expect(field).toHaveAccessibleDescription("Enter an amount");
  });
});

describe("StepperField", () => {
  function renderStepper(initial: number) {
    const onChange = vi.fn<(value: number) => void>();
    function Form() {
      const [count, setCount] = useState(initial);
      return (
        <StepperField
          label="Concurrent requests"
          value={count}
          onChange={(next) => {
            onChange(next);
            setCount(next);
          }}
          min={2}
          max={50}
        />
      );
    }
    render(<Form />);
    return {
      field: screen.getByRole("spinbutton", { name: "Concurrent requests" }),
      increase: screen.getByRole("button", { name: "Increase concurrent requests" }),
      decrease: screen.getByRole("button", { name: "Decrease concurrent requests" }),
      onChange,
    };
  }

  it("stops at its limits", async () => {
    const { field, increase, decrease, onChange } = renderStepper(49);
    await userEvent.click(increase);
    expect(field).toHaveValue("50");
    expect(increase).toHaveAttribute("aria-disabled", "true");
    expect(decrease).toHaveAttribute("aria-disabled", "false");

    await userEvent.click(increase);
    expect(field).toHaveValue("50");
    expect(onChange.mock.calls).toEqual([[50]]);
  });

  it("reacts to the arrow keys and to page up and page down", async () => {
    const { field, onChange } = renderStepper(10);
    await userEvent.click(field);
    await userEvent.keyboard("{ArrowUp}{PageUp}{ArrowDown}{PageDown}{PageDown}{PageDown}");
    expect(onChange.mock.calls.flat()).toEqual([11, 21, 20, 10, 2]);
    expect(field).toHaveAttribute("aria-valuenow", "2");
  });

  it("only passes on typed numbers that are allowed, and corrects the others when it is left", async () => {
    const { field, onChange } = renderStepper(10);
    await userEvent.clear(field);
    await userEvent.type(field, "25");
    expect(onChange.mock.calls.flat()).toEqual([2, 25]);

    await userEvent.clear(field);
    await userEvent.type(field, "99");
    expect(field).toHaveValue("99");
    expect(onChange).toHaveBeenLastCalledWith(9);
    await userEvent.tab();
    expect(field).toHaveValue("50");
    expect(onChange).toHaveBeenLastCalledWith(50);

    await userEvent.clear(field);
    await userEvent.tab();
    expect(field).toHaveValue("50");
  });

  it("keeps stepping while a button is held, and letting go is not another step", () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const wait = (milliseconds: number) => {
      // React renders between two steps, as it does in a browser.
      for (let passed = 0; passed < milliseconds; passed += 20) {
        act(() => void vi.advanceTimersByTime(20));
      }
    };
    const { field, increase } = renderStepper(10);
    fireEvent.pointerDown(increase);
    wait(1000);
    const reached = Number(field.getAttribute("aria-valuenow"));
    expect(reached).toBeGreaterThan(15);

    fireEvent.pointerUp(window);
    fireEvent.click(increase, { detail: 1 });
    wait(1000);
    expect(field).toHaveValue(String(reached));
  });
});
