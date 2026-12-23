import { useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { describeError } from "@/lib/api/client";

interface ResetDialogProps {
  onClose: () => void;
  onReset: () => Promise<unknown>;
}

/** Resetting throws away everything the user has done, so it is the one action that asks first. */
export function ResetDialog({ onClose, onReset }: ResetDialogProps) {
  const [state, setState] = useState<{ pending: boolean; problem?: string }>({ pending: false });

  async function reset() {
    setState({ pending: true });
    try {
      await onReset();
      onClose();
    } catch (error) {
      setState({ pending: false, problem: describeError(error).detail });
    }
  }

  return (
    <AlertDialog open onOpenChange={(open) => !open && !state.pending && onClose()}>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          // The entry of the account menu that opened the dialog is gone by now.
          event.preventDefault();
          document.querySelector("main")?.focus({ preventScroll: true });
        }}
      >
        <AlertDialogTitle className="text-section font-semibold">Reset the sandbox?</AlertDialogTitle>
        <AlertDialogDescription className="mt-3 text-body text-muted-foreground">
          You get two fresh wallets. Your current wallets, transactions and simulation results will no longer
          be available.
        </AlertDialogDescription>
        {state.problem && (
          <p role="alert" className="mt-4 text-label text-danger">
            {state.problem}
          </p>
        )}
        <div className="mt-8 flex flex-wrap justify-end gap-4">
          <AlertDialogCancel asChild>
            <Button variant="outline" size="panel">
              Cancel
            </Button>
          </AlertDialogCancel>
          <Button size="panel" pending={state.pending} onClick={() => void reset()}>
            Reset sandbox
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
