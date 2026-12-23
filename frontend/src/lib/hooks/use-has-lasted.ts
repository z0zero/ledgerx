import { useEffect, useState } from "react";

/** Whether a condition has held for a while. A message about something shorter would only flash. */
export function useHasLasted(condition: boolean, delayMs: number) {
  const [hasLasted, setHasLasted] = useState(false);
  useEffect(() => {
    if (!condition) {
      return;
    }
    const timer = setTimeout(() => setHasLasted(true), delayMs);
    return () => {
      clearTimeout(timer);
      setHasLasted(false);
    };
  }, [condition, delayMs]);
  return condition && hasLasted;
}
