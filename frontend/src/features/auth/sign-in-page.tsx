import { useMutation } from "@tanstack/react-query";
import { FormAlert } from "@/components/form-alert";
import { TextField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { describeFailure, parseCredentials } from "@/features/auth/account-forms";
import { AccountPage } from "@/features/auth/account-page";
import { PasswordField } from "@/features/auth/password-field";
import { useSession } from "@/features/auth/session";
import { useForm } from "@/lib/hooks/use-form";

export function Component() {
  const session = useSession();
  const signIn = useMutation({ mutationFn: session.signIn });
  const { draft, change, errors, failure, formProps } = useForm({
    initial: { email: "", password: "" },
    parse: parseCredentials,
    onSubmit: signIn.mutate,
    error: signIn.error,
  });
  const hasExpired = session.status === "signed-out" && session.expired;
  return (
    <AccountPage
      title="Sign in"
      notice={hasExpired ? "Your session has ended. Sign in again to continue." : undefined}
      alternative={{ question: "No account yet?", to: "/register", label: "Create account" }}
    >
      <form {...formProps} className="grid gap-6">
        <TextField
          label="Email"
          type="email"
          autoComplete="username"
          value={draft.email}
          onChange={(event) => change({ email: event.currentTarget.value })}
          error={errors.email}
        />
        <PasswordField
          autoComplete="current-password"
          value={draft.password}
          onChange={(event) => change({ password: event.currentTarget.value })}
          error={errors.password}
        />
        {failure && <FormAlert>{describeFailure(failure)}</FormAlert>}
        <Button type="submit" pending={signIn.isPending} className="mt-2">
          Sign in
        </Button>
      </form>
    </AccountPage>
  );
}
