import { useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link, Navigate } from "react-router";
import { FormAlert } from "@/components/form-alert";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { describeFailure } from "@/features/auth/account-forms";
import { useSession } from "@/features/auth/session";

interface AccountPageProps {
  title: string;
  /** One sentence that somebody has to know before filling in the form. */
  notice?: string;
  /** The way to the other page, for whoever is on the wrong one. */
  alternative: { question: string; to: string; label: string };
  /** The form. */
  children: ReactNode;
}

/** The frame of the pages for signing in and for creating an account. They stand on their own, outside of the application. */
export function AccountPage({ title, notice, alternative, children }: AccountPageProps) {
  const session = useSession();
  const demo = useMutation({ mutationFn: session.continueAsDemo });
  // Only for those who come here signed in. Whoever signs in on this page is taken to the start page by the session.
  const [hasAccount] = useState(session.user?.kind === "REGISTERED");

  if (hasAccount) {
    return <Navigate to="/" replace />;
  }
  return (
    // Not centered vertically, because the pages differ in height and the logo would jump from one to the other.
    <main tabIndex={-1} className="grid justify-center px-5 pt-[max(2rem,10dvh)] pb-8 outline-none">
      <title>{`${title} · LedgerX`}</title>
      <div className="w-[min(27.5rem,100vw-2.5rem)]">
        <Logo />
        <h1 className="mt-13 text-title font-semibold tracking-[-0.01em]">{title}</h1>
        {notice && <p className="mt-3 text-label text-pretty text-muted-foreground">{notice}</p>}
        <div className="mt-8.5">{children}</div>
        {session.demoAvailable && (
          <div className="mt-4 grid gap-4">
            {demo.error && <FormAlert>{describeFailure(demo.error)}</FormAlert>}
            <Button variant="outline" pending={demo.isPending} onClick={() => demo.mutate()}>
              Continue with a demo session
            </Button>
          </div>
        )}
        <p className="mt-8 text-label text-muted-foreground">
          {alternative.question}{" "}
          <Link
            to={alternative.to}
            className="inline-flex items-center rounded-control text-link underline underline-offset-4 transition-colors duration-150 hover:text-foreground touch:min-h-touch"
          >
            {alternative.label}
          </Link>
        </p>
      </div>
    </main>
  );
}
