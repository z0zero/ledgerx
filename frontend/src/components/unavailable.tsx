import { useEffect } from "react";
import { Navigate, type To } from "react-router";
import { toast } from "sonner";

interface UnavailableProps {
  /** What the address refers to, for example `simulation run`. */
  what: string;
  /** Where to go instead. */
  to: To;
}

/** For the address of something that does not exist for this user. Goes on to a page that does, and says why it is another one. */
export function Unavailable({ what, to }: UnavailableProps) {
  useEffect(() => {
    toast.error(`This ${what} is not available`, {
      id: "unavailable",
      description: "It belongs to another user, or a reset of the sandbox has removed it.",
    });
  }, [what]);
  return <Navigate to={to} replace />;
}
