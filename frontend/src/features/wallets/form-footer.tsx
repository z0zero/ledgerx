import { FormAlert } from "@/components/form-alert";
import { Button } from "@/components/ui/button";
import { onSingleClick } from "@/lib/single-click";

interface FormFooterProps {
  /** The id of the form, because the footer of a panel is outside of it. */
  formId: string;
  action: string;
  pending: boolean;
  /** Somebody has chosen another page. It has to wait for the answer. */
  isLeaving?: boolean;
  /** What went wrong, unless it is shown at one of the fields. */
  problem?: string;
  /** What the other button says. */
  cancel?: string;
  onCancel: () => void;
}

/** The buttons below a form in the side panel. */
export function FormFooter({
  formId,
  action,
  pending,
  isLeaving = false,
  problem,
  cancel = "Cancel",
  onCancel,
}: FormFooterProps) {
  return (
    <>
      {problem && <FormAlert>{problem}</FormAlert>}
      {isLeaving && (
        // Appears late, because most answers are there before anybody could read it.
        <p
          role="status"
          className="w-full animate-in text-small text-muted-foreground delay-500 duration-300 fade-in-0 fill-mode-backwards"
        >
          The next page opens as soon as there is an answer.
        </p>
      )}
      <Button
        variant="link"
        size="panel"
        // What has been sent cannot be called back.
        aria-disabled={pending || undefined}
        // It may have said something else a moment ago. A double click must not close the form that has just begun again.
        onClick={onSingleClick(onCancel)}
      >
        {cancel}
      </Button>
      <Button type="submit" form={formId} size="panel" pending={pending}>
        {action}
      </Button>
    </>
  );
}
