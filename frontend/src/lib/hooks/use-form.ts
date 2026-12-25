import { useEffect, useId, useRef, useState, type SubmitEvent } from "react";
import { ApiError } from "@/lib/api/client";
import type { ErrorCode } from "@/lib/api/types";

/** One message per field that has to be corrected. */
export type FieldErrors<Draft> = Partial<Record<keyof Draft, string>>;

/** What can be sent, or what keeps it from being sent. */
export type Parsed<Input, Draft> =
  { input: Input; errors?: undefined } | { input?: undefined; errors: FieldErrors<Draft> };

interface FormOptions<Draft, Input> {
  /** What the fields show at first. Its keys are the names that the API uses for them. */
  initial: Draft;
  parse: (draft: Draft) => Parsed<Input, Draft>;
  onSubmit: (input: Input) => void;
  /** Why the last submission failed. */
  error: Error | null;
  /** The fields that are to blame for refusals without a list of fields, for example a name that is already taken. */
  fieldOf?: Partial<Record<ErrorCode, keyof Draft>>;
}

/**
 * The behavior that all forms share. Nobody is corrected before the first attempt to submit, from then on the messages follow
 * what is typed. Every refused attempt leads to the first field that needs attention.
 */
export function useForm<Draft extends object, Input>(options: FormOptions<Draft, Input>) {
  const { initial, parse, onSubmit, error, fieldOf = {} } = options;
  const id = useId();
  const element = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState(initial);
  const [submitted, setSubmitted] = useState<Draft>();

  const refused = refusedFields(error, draft, fieldOf);
  const errors: FieldErrors<Draft> = submitted
    ? { ...parse(draft).errors, ...stillShown(refused, submitted, draft) }
    : {};

  useEffect(() => {
    element.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [submitted, error]);

  function submit(event: SubmitEvent) {
    event.preventDefault();
    // A copy, because a second attempt without any change has to lead to the first problem again.
    setSubmitted({ ...draft });
    const { input } = parse(draft);
    if (input !== undefined) {
      onSubmit(input);
    }
  }

  return {
    draft,
    change: (changes: Partial<Draft>) => setDraft((current) => ({ ...current, ...changes })),
    /** Begins again with other values, as if the form had just been opened. */
    restart: (next: Draft) => {
      setDraft(next);
      setSubmitted(undefined);
    },
    errors,
    /** The error, unless it is about one of the fields. */
    failure: Object.keys(refused).length === 0 ? error : null,
    /** For the form element. Buttons outside of it refer to the `id`. */
    formProps: { id, ref: element, noValidate: true, onSubmit: submit },
  };
}

function refusedFields<Draft extends object>(
  error: Error | null,
  draft: Draft,
  fieldOf: Partial<Record<ErrorCode, keyof Draft>>,
): FieldErrors<Draft> {
  if (!(error instanceof ApiError)) {
    return {};
  }
  const { code, detail, errors = [] } = error.problem;
  const field = fieldOf[code];
  const messages = field === undefined ? errors : [{ field, message: detail }];
  return fromEntries(
    messages.filter((item) => item.field in draft).map((item) => [item.field, item.message]),
  );
}

/** The server spoke about the values it got. A message is out of date as soon as its field shows another value. */
function stillShown<Draft extends object>(refused: FieldErrors<Draft>, submitted: Draft, draft: Draft) {
  const names = Object.keys(refused) as (keyof Draft)[];
  const unchanged = names.filter((name) => submitted[name] === draft[name]);
  return fromEntries<Draft>(unchanged.map((name) => [name, refused[name]]));
}

function fromEntries<Draft>(entries: [PropertyKey, string | undefined][]) {
  return Object.fromEntries(entries) as FieldErrors<Draft>;
}
