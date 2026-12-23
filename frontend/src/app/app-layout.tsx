import { useEffect, useRef, useState } from "react";
import { Navigate, NavigationType, Outlet, useLocation, useNavigate, useNavigationType } from "react-router";
import { ResetDialog } from "@/app/reset-dialog";
import { AppShell } from "@/components/shell/app-shell";
import { useSession } from "@/features/auth/session";

/** The frame around every page that belongs to a user. Nobody gets in without a session. */
export function AppLayout() {
  const session = useSession();
  const navigate = useNavigate();
  const [isResetting, setIsResetting] = useState(false);
  usePageStart();

  if (session.status === "signed-out") {
    return <Navigate to="/sign-in" replace />;
  }
  return (
    <AppShell
      user={session.user}
      onSignOut={() => void session.signOut()}
      onResetSandbox={() => setIsResetting(true)}
      onCreateAccount={() => void navigate("/register")}
      onSignIn={() => void navigate("/sign-in")}
    >
      <Outlet />
      {isResetting && <ResetDialog onClose={() => setIsResetting(false)} onReset={session.resetSandbox} />}
    </AppShell>
  );
}

/** A new page starts at its top, for the eyes as well as for the keyboard. Going back keeps the position. */
function usePageStart() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  const shown = useRef(pathname);
  useEffect(() => {
    if (shown.current === pathname) {
      return;
    }
    shown.current = pathname;
    document.getElementById("content")?.focus({ preventScroll: true });
    if (navigationType !== NavigationType.Pop) {
      window.scrollTo(0, 0);
    }
  }, [pathname, navigationType]);
}
