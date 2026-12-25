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

interface ConfirmDialogProps {
  title: string;
  /** What will be lost. */
  description: string;
  /** Names the button after what it does. */
  action: string;
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
}

/** For the few actions that throw away everything the user has done. Nothing else asks first. */
export function ConfirmDialog({ title, description, action, onConfirm, onClose }: ConfirmDialogProps) {
  const [state, setState] = useState<{ pending: boolean; problem?: string }>({ pending: false });

  async function confirm() {
    setState({ pending: true });
    try {
      await onConfirm();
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
        <AlertDialogTitle className="text-section font-semibold">{title}</AlertDialogTitle>
        <AlertDialogDescription className="mt-3 text-body text-muted-foreground">
          {description}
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
          <Button size="panel" pending={state.pending} onClick={() => void confirm()}>
            {action}
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
