import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import type {
  ChangeEvent,
  ClipboardEvent,
  ComponentProps,
  KeyboardEvent,
  MouseEvent,
  ReactNode,
} from "react";
import { CircleAlert, Minus, Plus } from "lucide-react";
import {
  caretPosition,
  deleteDigit,
  digitsOf,
  groupDigits,
  pastedDigits,
  tidy,
  type AmountDraft,
} from "@/components/amount-editing";
import { Input } from "@/components/ui/input";
import { parseRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

interface FieldProps {
  label: string;
  /** Helps to fill in the field. An error takes its place. */
  hint?: ReactNode;
  error?: string;
}

/** Ties a control to its label and its message. Spread it onto the control. */
interface FieldIds {
  id: string;
  "aria-labelledby": string;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
}

export function FormField({
  label,
  hint,
  error,
  children,
}: FieldProps & { children: (ids: FieldIds) => ReactNode }) {
  const id = useId();
  const labelId = `${id}-label`;
  const messageId = `${id}-message`;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2.5">
      <label id={labelId} htmlFor={id} className="justify-self-start text-body font-medium">
        {label}
      </label>
      {children({
        id,
        // `htmlFor` only names form elements. A radio group, for example, is not one.
        "aria-labelledby": labelId,
        "aria-describedby": (error ?? hint) ? messageId : undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {error ? (
        <p id={messageId} role="alert" className="flex gap-2.5 text-small text-danger">
          <CircleAlert aria-hidden className="mt-0.75 size-5 shrink-0" />
          {error}
        </p>
      ) : (
        hint && (
          <p id={messageId} className="text-small text-muted-foreground">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

type InputProps<Own extends string = never> = Omit<ComponentProps<"input">, keyof FieldIds | Own>;

export function TextField({ label, hint, error, ...props }: FieldProps & InputProps) {
  return (
    <FormField label={label} hint={hint} error={error}>
      {(ids) => <Input {...ids} {...props} />}
    </FormField>
  );
}

interface MoneyFieldProps extends FieldProps, InputProps<"value" | "onChange" | "onBlur" | "onPaste"> {
  /** Whole rupiah. Null while the field is empty. */
  value: number | null;
  onChange: (value: number | null) => void;
}

/** Groups the digits while somebody types, and keeps the caret next to the digit it was at. */
export function MoneyField({ label, hint, error, value, onChange, className, ...props }: MoneyFieldProps) {
  // A new object every time, so the field is drawn again even if the form has not accepted the change.
  const [draft, setDraft] = useState<{ digits: string } | null>(null);
  // The draft is only a way to write the value. When the value was changed from outside, the draft is out of date.
  const isCurrent = draft !== null && parseRupiah(draft.digits) === value;
  const digits = isCurrent ? draft.digits : (value?.toString() ?? "");

  function edit(input: HTMLInputElement, next: AmountDraft) {
    const tidied = tidy(next);
    const text = groupDigits(tidied.digits);
    const caret = caretPosition(text, tidied.caret);
    // React does not touch an input that already shows the right text, so the caret stays where it is put now.
    input.value = text;
    input.setSelectionRange(caret, caret);
    setDraft({ digits: tidied.digits });
    const amount = parseRupiah(tidied.digits);
    if (amount !== value) {
      onChange(amount);
    }
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const next = {
      digits: digitsOf(input.value),
      caret: digitsOf(input.value.slice(0, input.selectionStart ?? undefined)).length,
    };
    const inputType = event.nativeEvent instanceof InputEvent ? event.nativeEvent.inputType : "";
    const onlySeparatorDeleted = next.digits === digits && inputType.startsWith("deleteContent");
    if (onlySeparatorDeleted) {
      edit(input, deleteDigit(next, inputType === "deleteContentForward" ? "after" : "before"));
    } else {
      edit(input, next);
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    event.preventDefault();
    const input = event.currentTarget;
    const pasted = pastedDigits(event.clipboardData.getData("text"));
    if (pasted === "") {
      return;
    }
    const before = digitsOf(input.value.slice(0, input.selectionStart ?? undefined)) + pasted;
    const after = digitsOf(input.value.slice(input.selectionEnd ?? undefined));
    edit(input, { digits: before + after, caret: before.length });
  }

  return (
    <FormField label={label} hint={hint} error={error}>
      {(ids) => (
        <div className="relative">
          <Input
            {...ids}
            {...props}
            inputMode="numeric"
            autoComplete="off"
            value={groupDigits(digits)}
            onChange={handleChange}
            onPaste={handlePaste}
            onBlur={() => setDraft(null)}
            className={cn("peer pl-18 tabular-nums", className)}
          />
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-4.75 flex items-center text-subtitle peer-read-only:opacity-50"
          >
            Rp
          </span>
        </div>
      )}
    </FormField>
  );
}

interface StepperFieldProps extends FieldProps {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
}

/** A small whole number, set with the buttons, the arrow keys or by typing. */
export function StepperField({ label, hint, error, value, onChange, min, max }: StepperFieldProps) {
  // What somebody is typing. It can be empty or out of range for a moment, and is only passed on when it is not.
  const [draft, setDraft] = useState<string | null>(null);
  const isAllowed = (number: number) => number >= min && number <= max;

  function commit(next: number) {
    setDraft(null);
    const allowed = Math.min(max, Math.max(min, next));
    if (allowed !== value) {
      onChange(allowed);
    }
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const typed = digitsOf(event.currentTarget.value);
    setDraft(typed);
    if (typed !== "" && isAllowed(Number(typed)) && Number(typed) !== value) {
      onChange(Number(typed));
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    const targets: Record<string, number> = {
      ArrowUp: value + 1,
      ArrowDown: value - 1,
      PageUp: value + 10,
      PageDown: value - 10,
    };
    const target = targets[event.key];
    if (target !== undefined) {
      event.preventDefault();
      commit(target);
    }
  }

  return (
    <FormField label={label} hint={hint} error={error}>
      {(ids) => (
        <div className="flex h-14 items-center rounded-control border border-input bg-field -outline-offset-1 outline-indigo has-aria-invalid:border-danger has-[input:focus-visible]:outline-2 touch:min-h-touch">
          <StepButton
            label={`Decrease ${label.toLowerCase()}`}
            disabled={value <= min}
            onStep={() => commit(value - 1)}
          >
            <Minus aria-hidden className="size-7" strokeWidth={1.75} />
          </StepButton>
          <input
            {...ids}
            role="spinbutton"
            aria-valuenow={value}
            aria-valuemin={min}
            aria-valuemax={max}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={max.toString().length}
            value={draft ?? value}
            onChange={handleChange}
            onBlur={() => commit(draft ? Number(draft) : value)}
            onKeyDown={handleKeyDown}
            className="-my-px min-w-0 grow self-stretch text-center text-lead tabular-nums outline-none"
          />
          <StepButton
            label={`Increase ${label.toLowerCase()}`}
            disabled={value >= max}
            onStep={() => commit(value + 1)}
          >
            <Plus aria-hidden className="size-7" strokeWidth={1.75} />
          </StepButton>
        </div>
      )}
    </FormField>
  );
}

const REPEAT_AFTER_MS = 400;
const REPEAT_EVERY_MS = 60;

interface StepButtonProps {
  label: string;
  disabled: boolean;
  onStep: () => void;
  children: ReactNode;
}

/** One step per click. Holding the button repeats the step, because 50 requests should not take 48 clicks. */
function StepButton({ label, disabled, onStep, children }: StepButtonProps) {
  const [held, setHeld] = useState(false);
  const repeated = useRef(false);
  const step = useEffectEvent(onStep);

  useEffect(() => {
    if (!held) {
      return;
    }
    const release = () => setHeld(false);
    let timer = setTimeout(function repeat() {
      repeated.current = true;
      step();
      timer = setTimeout(repeat, REPEAT_EVERY_MS);
    }, REPEAT_AFTER_MS);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, [held]);

  function handleClick(event: MouseEvent) {
    // Letting go after holding also counts as a click. Clicks without a pointer, from a keyboard or a screen reader, have no detail.
    if (event.detail === 0 || !repeated.current) {
      onStep();
    }
  }

  return (
    <button
      type="button"
      aria-label={label}
      // Not `disabled`: a disabled button would swallow the release when the limit is reached while it is held.
      aria-disabled={disabled}
      // The arrow keys do the same inside the field, so keyboard users get a single stop.
      tabIndex={-1}
      onPointerDown={() => {
        repeated.current = false;
        setHeld(true);
      }}
      onClick={handleClick}
      className="relative -my-px grid w-1/4 shrink-0 touch-manipulation place-items-center self-stretch rounded-control transition-colors duration-150 select-none after:absolute after:inset-y-3 after:border-l after:border-divider first:after:right-0 last:after:left-0 hover:text-link aria-disabled:cursor-default aria-disabled:text-subtle-foreground"
    >
      {children}
    </button>
  );
}
