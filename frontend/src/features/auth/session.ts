import { createContext, use } from "react";
import type { UserProfile } from "@/lib/api/types";

/** A user exists only while somebody is signed in, so a page has to look at the status before it can show anything. */
export type SessionState =
  | { status: "signed-in"; user: UserProfile }
  | {
      status: "signed-out";
      user: null;
      /** The session ended although nobody signed out. The sign-in page explains why it appeared. */
      expired: boolean;
    };

export interface Credentials {
  email: string;
  password: string;
}

export interface NewAccount extends Credentials {
  displayName: string;
}

/**
 * They open the start page or the sign-in page themselves, so the caller never navigates. A refusal rejects with the
 * error of the API client, which is for the caller to show.
 */
export interface SessionActions {
  signIn: (credentials: Credentials) => Promise<void>;
  /** Creates an account and signs in. */
  register: (account: NewAccount) => Promise<void>;
  /** Somebody who is already in a demo session keeps it. Without sandbox mode only `demoAvailable` changes. */
  continueAsDemo: () => Promise<void>;
  /** Never rejects. If the server does not answer, the user stays signed in and a message says so. */
  signOut: () => Promise<void>;
  /** Replaces all wallets and confirms it. */
  resetSandbox: () => Promise<void>;
}

export type SessionAccess = SessionState &
  SessionActions & {
    /** False once the server has said that it does not run in sandbox mode. Nothing may mention demo sessions then. */
    demoAvailable: boolean;
  };

export const SessionContext = createContext<SessionAccess | null>(null);

export function useSession() {
  const session = use(SessionContext);
  if (!session) {
    throw new Error("useSession works only below a SessionProvider");
  }
  return session;
}
