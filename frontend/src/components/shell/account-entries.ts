import { LogIn, LogOut, RotateCcw, UserPlus, type LucideIcon } from "lucide-react";
import type { UserProfile } from "@/lib/api/types";

export type AccountUser = Pick<UserProfile, "displayName" | "email" | "kind">;

export interface AccountActions {
  onSignOut: () => void;
  onResetSandbox: () => void;
  onCreateAccount: () => void;
  onSignIn: () => void;
}

interface AccountEntry {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
}

/** What somebody can do with their account. Demo users have none yet, so they can create one or sign in to one. */
export function accountEntries(kind: AccountUser["kind"], actions: AccountActions): AccountEntry[] {
  const demoOnly = [
    { label: "Create account", icon: UserPlus, onSelect: actions.onCreateAccount },
    { label: "Sign in", icon: LogIn, onSelect: actions.onSignIn },
  ];
  return [
    ...(kind === "DEMO" ? demoOnly : []),
    { label: "Reset sandbox", icon: RotateCcw, onSelect: actions.onResetSandbox },
    { label: "Sign out", icon: LogOut, onSelect: actions.onSignOut },
  ];
}
