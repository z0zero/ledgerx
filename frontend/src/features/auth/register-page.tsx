import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { FormAlert } from "@/components/form-alert";
import { TextField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { describeFailure, parseNewAccount } from "@/features/auth/account-forms";
import { AccountPage } from "@/features/auth/account-page";
import { PasswordField } from "@/features/auth/password-field";
import { useSession } from "@/features/auth/session";
import { useForm } from "@/lib/hooks/use-form";

export function Component() {
  const session = useSession();
  // As it was when the page opened, so the sentence about the demo wallets does not disappear while the next page is loaded.
  const [isDemoUser] = useState(session.user?.kind === "DEMO");
  const register = useMutation({ mutationFn: session.register });
  const { draft, change, errors, failure, formProps } = useForm({
    initial: { displayName: "", email: "", password: "" },
    parse: parseNewAccount,
    onSubmit: register.mutate,
    error: register.error,
    fieldOf: { EMAIL_ALREADY_REGISTERED: "email" },
  });
  return (
    <AccountPage
      title="Create account"
      notice={isDemoUser ? "Your demo wallets stay behind, and your new account starts empty." : undefined}
      alternative={{ question: "Already have an account?", to: "/sign-in", label: "Sign in" }}
    >
      <form {...formProps} className="grid gap-6">
        <TextField
          label="Name"
          autoComplete="name"
          maxLength={60}
          value={draft.displayName}
          onChange={(event) => change({ displayName: event.currentTarget.value })}
          error={errors.displayName}
        />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          maxLength={254}
          value={draft.email}
          onChange={(event) => change({ email: event.currentTarget.value })}
          error={errors.email}
        />
        <PasswordField
          autoComplete="new-password"
          hint="At least 10 characters."
          value={draft.password}
          onChange={(event) => change({ password: event.currentTarget.value })}
          error={errors.password}
        />
        {failure && <FormAlert>{describeFailure(failure)}</FormAlert>}
        <Button type="submit" pending={register.isPending} className="mt-2">
          Create account
        </Button>
      </form>
    </AccountPage>
  );
}
