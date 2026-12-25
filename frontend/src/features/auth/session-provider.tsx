import { Fragment, useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { bootstrap, startDemo, type Start } from "@/features/auth/bootstrap";
import { SessionContext, type SessionActions, type SessionState } from "@/features/auth/session";
import { signOutFlag } from "@/features/auth/sign-out-flag";
import { StartupPage, type StartupStatus } from "@/features/auth/startup-page";
import { api, describeError, read } from "@/lib/api/client";
import { useResetSandbox } from "@/lib/api/mutations";
import { sessionStore, type SessionEvent } from "@/lib/api/session-store";
import type { Session, UserProfile } from "@/lib/api/types";

interface SessionProviderProps {
  /** Leaves an address that belongs to the previous user or to old wallets. Resolves when the start page is open. */
  openStartPage: () => Promise<void>;
  children: ReactNode;
}

/**
 * Knows who uses the application. The children are on the screen only while that is clear, so none of them has to deal
 * with a session that is about to start.
 */
export function SessionProvider({ openStartPage, children }: SessionProviderProps) {
  const queryClient = useQueryClient();
  const reset = useResetSandbox();
  const [state, setState] = useState<{ status: StartupStatus } | SessionState>({ status: "starting" });
  const [demoAvailable, setDemoAvailable] = useState(true);
  const [generation, setGeneration] = useState(0);
  const [isStartingOver, setIsStartingOver] = useState(false);

  /** Nothing that was loaded for the previous user may be seen by the next one. */
  function changeTo(next: typeof state) {
    queryClient.clear();
    setState(next);
  }

  function enter(session: Session) {
    sessionStore.open(session);
    signOutFlag.clear();
    changeTo({ status: "signed-in", user: session.user });
  }

  /**
   * Takes away the pages at once, because their address and their inputs refer to wallets that are out of reach. New ones
   * appear when the start page is open. The key is for a start page that opens before React has removed the old pages.
   */
  async function startOver() {
    queryClient.clear();
    setGeneration((current) => current + 1);
    setIsStartingOver(true);
    await openStartPage();
    setIsStartingOver(false);
  }

  // Everything that had the focus is gone after a reset.
  useEffect(() => {
    if (generation > 0 && !isStartingOver) {
      document.querySelector("main")?.focus({ preventScroll: true });
    }
  }, [generation, isStartingOver]);

  const finishStart = useEffectEvent((start: Start) => {
    setDemoAvailable(start.demoAvailable);
    if (start.session) {
      enter(start.session);
    } else {
      changeTo({ status: "signed-out", user: null, expired: false });
    }
  });

  const isStarting = !("user" in state);
  useEffect(() => {
    if (!isStarting) {
      return;
    }
    const controller = new AbortController();
    bootstrap(controller.signal, (obstacle) => setState({ status: obstacle })).then(finishStart, () => {
      // Aborted, so nobody waits for it any more.
    });
    return () => controller.abort();
  }, [isStarting]);

  const handleEvent = useEffectEvent(({ type, user }: SessionEvent) => {
    if (type === "account-changed") {
      setState({ status: "signed-in", user });
      void startOver();
      toast("The account has changed", { description: describeChange(user) });
    } else if (user.kind === "DEMO") {
      changeTo({ status: "starting" });
      toast("Your demo session has ended", {
        description: "You get a new one with fresh wallets.",
      });
    } else {
      changeTo({ status: "signed-out", user: null, expired: true });
    }
  });
  useEffect(() => sessionStore.subscribe((event) => handleEvent(event)), []);

  const actions: SessionActions = {
    async signIn(credentials) {
      enter(await read(api.POST("/api/v1/auth/login", { body: credentials })));
      await openStartPage();
    },

    async register(account) {
      enter(await read(api.POST("/api/v1/auth/register", { body: account })));
      await openStartPage();
    },

    async continueAsDemo() {
      if (sessionStore.current?.user.kind !== "DEMO") {
        const session = await startDemo();
        if (!session) {
          setDemoAvailable(false);
          return;
        }
        enter(session);
      }
      await openStartPage();
    },

    async signOut() {
      // Set before the answer, in case another request notices the end of the session first.
      signOutFlag.set();
      try {
        await api.POST("/api/v1/auth/logout", { body: {} });
      } catch (error) {
        signOutFlag.clear();
        toast.error("You are still signed in", { description: describeError(error).detail });
        return;
      }
      sessionStore.close();
      changeTo({ status: "signed-out", user: null, expired: false });
    },

    async resetSandbox() {
      await reset.mutateAsync();
      toast.success("The sandbox was reset", { duration: 4_000 });
      await startOver();
    },
  };

  if (isStarting || isStartingOver) {
    return (
      <StartupPage
        status={isStarting ? state.status : "starting"}
        onUseAccount={() => changeTo({ status: "signed-out", user: null, expired: false })}
      />
    );
  }
  return (
    <SessionContext value={{ ...state, ...actions, demoAvailable }}>
      <Fragment key={generation}>{children}</Fragment>
    </SessionContext>
  );
}

/** All tabs share one cookie, so the change must come from one of them. */
function describeChange({ kind, displayName }: UserProfile) {
  return kind === "DEMO" ? "Another tab started a demo session." : `Another tab signed in as ${displayName}.`;
}
