import { FormAlert } from "@/components/form-alert";
import { Button } from "@/components/ui/button";

interface FormFooterProps {
  /** The id of the form, because the footer of a panel is outside of it. */
  formId: string;
  action: string;
  pending: boolean;
  /** What went wrong, unless it is shown at one of the fields. */
  problem?: string;
  onCancel: () => void;
}

/** The buttons below a form in the side panel. */
export function FormFooter({ formId, action, pending, problem, onCancel }: FormFooterProps) {
  return (
    <>
      {problem && <FormAlert>{problem}</FormAlert>}
      {/* What has been sent cannot be called back. */}
      <Button variant="link" size="panel" aria-disabled={pending || undefined} onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit" form={formId} size="panel" pending={pending}>
        {action}
      </Button>
    </>
  );
}
