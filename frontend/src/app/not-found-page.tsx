import { Link } from "react-router";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";

export function Component() {
  return (
    <>
      <PageHeader title="Page not found" />
      <EmptyState
        title="There is nothing at this address."
        action={
          <Button asChild variant="outline">
            <Link to="/">Back to the overview</Link>
          </Button>
        }
      />
    </>
  );
}
