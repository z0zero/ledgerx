import { FormAlert } from "@/components/form-alert";
import { Button } from "@/components/ui/button";

interface FormFooterProps {
  /** The id of the form, because the footer of a panel is outside of it. */
  formId: string;
  action: string;
  pending: boolean;
  /** The first attempt had no clear answer. It can be repeated, but not cancelled any more. */
  isRepeat?: boolean;
  /** What went wrong, unless it is shown at one of the fields. */
  problem?: string;
  onCancel: () => void;
}

/** The buttons below a form in the side panel. */
export function FormFooter({
  formId,
  action,
  pending,
  isRepeat = false,
  problem,
  onCancel,
}: FormFooterProps) {
  return (
    <>
      {problem && <FormAlert>{problem}</FormAlert>}
      {/* What has been sent cannot be called back. */}
      <Button variant="link" size="panel" aria-disabled={pending || undefined} onClick={onCancel}>
        {isRepeat ? "Close" : "Cancel"}
      </Button>
      <Button type="submit" form={formId} size="panel" pending={pending}>
        {isRepeat ? "Try again" : action}
      </Button>
    </>
  );
}
