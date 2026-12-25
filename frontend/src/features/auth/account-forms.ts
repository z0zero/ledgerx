import type { Credentials, NewAccount } from "@/features/auth/session";
import { ApiError, describeError } from "@/lib/api/client";
import { pluralize } from "@/lib/format";
import type { FieldErrors, Parsed } from "@/lib/hooks/use-form";

export function parseCredentials({ email, password }: Credentials): Parsed<Credentials, Credentials> {
  return parsed(
    { email: email.trim(), password },
    { email: checkEmail(email), password: password === "" ? "Enter your password." : undefined },
  );
}

export function parseNewAccount({
  displayName,
  email,
  password,
}: NewAccount): Parsed<NewAccount, NewAccount> {
  return parsed(
    { displayName: displayName.trim(), email: email.trim(), password },
    {
      displayName: displayName.trim() === "" ? "Enter your name." : undefined,
      email: checkEmail(email),
      password: checkNewPassword(password),
    },
  );
}

function parsed<Input>(input: Input, errors: FieldErrors<Input>): Parsed<Input, Input> {
  return Object.values(errors).some((message) => message !== undefined) ? { errors } : { input };
}

/** Finds typing errors. Whether the address is acceptable is for the server to say. */
function checkEmail(email: string) {
  return /^[^\s@]+@[^\s@]+$/.test(email.trim()) ? undefined : "Enter a valid email address.";
}

/** The upper limit is measured in bytes, because that is what the hash function of the server limits. */
function checkNewPassword(password: string) {
  if (Array.from(password).length < 10) {
    return "Use at least 10 characters.";
  }
  return new TextEncoder().encode(password).length > 72
    ? "Use at most 72 characters. Accented letters and emoji count more than once."
    : undefined;
}

/** Why nobody was let in, and after too many attempts also when the next one makes sense. */
export function describeFailure(error: Error) {
  const { detail } = describeError(error);
  const waitMs = error instanceof ApiError ? error.retryAfterMs : undefined;
  return waitMs === undefined ? detail : `${detail} The next attempt is possible in ${formatWait(waitMs)}.`;
}

/** `45 seconds`, `15 minutes`. Rounded up, because whoever comes back too early is refused again. */
function formatWait(milliseconds: number) {
  const seconds = Math.ceil(milliseconds / 1_000);
  return seconds < 60 ? pluralize(seconds, "second") : pluralize(Math.ceil(seconds / 60), "minute");
}
