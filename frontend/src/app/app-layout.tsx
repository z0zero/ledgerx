import { useState } from "react";
import { Navigate, Outlet, useNavigate } from "react-router";
import { ConfirmDialog } from "@/app/confirm-dialog";
import { AppShell } from "@/components/shell/app-shell";
import { useSession } from "@/features/auth/session";

/** The frame around every page that belongs to a user. Nobody gets in without a session. */
export function AppLayout() {
  const session = useSession();
  const navigate = useNavigate();
  const [question, setQuestion] = useState<"reset" | "leave-demo">();

  if (session.status === "signed-out") {
    return <Navigate to="/sign-in" replace />;
  }
  return (
    <AppShell
      user={session.user}
      onSignOut={() => (session.user.kind === "DEMO" ? setQuestion("leave-demo") : void session.signOut())}
      onResetSandbox={() => setQuestion("reset")}
      onCreateAccount={() => void navigate("/register")}
      onSignIn={() => void navigate("/sign-in")}
    >
      <Outlet />
      {question === "reset" && (
        <ConfirmDialog
          title="Reset the sandbox?"
          description="You get two fresh wallets. Your current wallets, transactions and simulation results will no longer be available."
          action="Reset sandbox"
          onConfirm={session.resetSandbox}
          onClose={() => setQuestion(undefined)}
        />
      )}
      {question === "leave-demo" && (
        <ConfirmDialog
          title="Leave this demo session?"
          description="A demo user has no password, so there is no way back. The wallets, transactions and simulation results of this session will no longer be available."
          action="Sign out"
          onConfirm={session.signOut}
          onClose={() => setQuestion(undefined)}
        />
      )}
    </AppShell>
  );
}
