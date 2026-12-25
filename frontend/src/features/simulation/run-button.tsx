import type { ComponentProps } from "react";
import { Play, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface RunButtonProps extends Omit<ComponentProps<typeof Button>, "children"> {
  /** There is a result already, so the same experiment runs once more. */
  isRepetition?: boolean;
}

export function RunButton({ isRepetition = false, ...props }: RunButtonProps) {
  return (
    <Button {...props}>
      {isRepetition ? <RefreshCw aria-hidden /> : <Play aria-hidden />}
      {isRepetition ? "Run again" : "Run simulation"}
    </Button>
  );
}
