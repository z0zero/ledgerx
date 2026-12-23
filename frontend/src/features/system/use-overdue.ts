import { useEffect, useState } from "react";

/** Whether something has been going on for longer than `limit` milliseconds. */
export function useOverdue(isBusy: boolean, limit: number) {
  const [isOverdue, setIsOverdue] = useState(false);
  useEffect(() => {
    if (!isBusy) {
      return;
    }
    const timer = setTimeout(() => setIsOverdue(true), limit);
    return () => {
      clearTimeout(timer);
      setIsOverdue(false);
    };
  }, [isBusy, limit]);
  return isOverdue;
}
