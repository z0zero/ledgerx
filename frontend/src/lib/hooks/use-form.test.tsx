import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { TextField } from "@/components/form-field";
import { ApiError } from "@/lib/api/client";
import type { ErrorCode, Problem } from "@/lib/api/types";
import { useForm } from "@/lib/hooks/use-form";

interface Person {
  name: string;
  city: string;
}

const required = (value: string) => (value === "" ? "Required." : undefined);
const send = vi.fn<(person: Person) => Error | null>();

function Form() {
  const [error, setError] = useState<Error | null>(null);
  const { draft, change, restart, errors, failure, formProps } = useForm<Person, Person>({
    initial: { name: "", city: "" },
    parse: (person) =>
      person.name && person.city
        ? { input: person }
        : { errors: { name: required(person.name), city: required(person.city) } },
    onSubmit: (person) => setError(send(person)),
    error,
    fieldOf: { WALLET_NAME_TAKEN: "name" },
  });
  return (
    <form {...formProps}>
      {(["name", "city"] as const).map((field) => (
        <TextField
          key={field}
          label={field}
          value={draft[field]}
          onChange={(event) => change({ [field]: event.currentTarget.value })}
          error={errors[field]}
        />
      ))}
      {failure && <p role="status">{failure.message}</p>}
      <button>Send</button>
      <button type="button" onClick={() => restart({ name: "", city: "Bandung" })}>
        Again
      </button>
    </form>
  );
}

const refusal = (code: ErrorCode, members: Partial<Problem> = {}) =>
  new ApiError({
    type: "urn:ledgerx:problem:test",
    title: "Refused",
    status: 400,
    detail: "Refused by the server.",
    instance: "/api/v1",
    code,
    requestId: "req_1",
    ...members,
  });

const field = (name: string) => screen.getByRole("textbox", { name });
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const messages = () => screen.queryAllByRole("alert").map((alert) => alert.textContent);

beforeEach(() => {
  send.mockReset().mockReturnValue(null);
  render(<Form />);
});

it("corrects nobody before the first attempt and follows the typing afterwards", async () => {
  await userEvent.type(field("name"), "Ayu");
  await userEvent.clear(field("name"));
  expect(messages()).toEqual([]);

  await press("Send");
  expect(messages()).toEqual(["Required.", "Required."]);
  expect(field("name")).toHaveFocus();

  await userEvent.type(field("name"), "Ayu");
  expect(messages()).toEqual(["Required."]);
  expect(send).not.toHaveBeenCalled();
});

it("leads every failed attempt to the first field that is wrong", async () => {
  await userEvent.type(field("name"), "Ayu");
  await press("Send");
  expect(field("city")).toHaveFocus();

  await press("Send");
  expect(field("city")).toHaveFocus();
});

it("is sent with the Enter key", async () => {
  await userEvent.type(field("name"), "Ayu");
  await userEvent.type(field("city"), "Bandung{Enter}");
  expect(send).toHaveBeenCalledExactlyOnceWith({ name: "Ayu", city: "Bandung" });
});

it.each([
  [
    "a list of fields",
    refusal("VALIDATION_FAILED", { errors: [{ field: "name", message: "Not this one." }] }),
  ],
  ["a code that belongs to a field", refusal("WALLET_NAME_TAKEN", { detail: "Not this one." })],
])("shows a refusal with %s at the field, as long as it shows the refused value", async (_, error) => {
  send.mockReturnValue(error);
  await userEvent.type(field("name"), "Ayu");
  await userEvent.type(field("city"), "Bandung");
  await press("Send");

  expect(messages()).toEqual(["Not this one."]);
  expect(field("name")).toHaveAccessibleDescription("Not this one.");
  expect(field("name")).toHaveFocus();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();

  await userEvent.type(field("city"), " Barat");
  expect(messages()).toEqual(["Not this one."]);
  await userEvent.type(field("name"), "!");
  expect(messages()).toEqual([]);
});

it.each([
  ["without a field", refusal("RATE_LIMITED")],
  [
    "about a field that is not in this form",
    refusal("VALIDATION_FAILED", { errors: [{ field: "age", message: "" }] }),
  ],
  ["because nobody answered", new Error("No answer")],
])("leaves a failure %s to the form", async (_, error) => {
  send.mockReturnValue(error);
  await userEvent.type(field("name"), "Ayu");
  await userEvent.type(field("city"), "Bandung");
  await press("Send");

  expect(messages()).toEqual([]);
  expect(screen.getByRole("status")).toHaveTextContent(error.message);
  expect(field("name")).toHaveValue("Ayu");
});

it("begins again with other values and without messages", async () => {
  await press("Send");
  await press("Again");

  expect(field("city")).toHaveValue("Bandung");
  expect(messages()).toEqual([]);
});
