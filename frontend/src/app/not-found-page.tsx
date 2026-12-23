import { Link } from "react-router";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";

export function Component() {
  return (
    <>
      <PageHeader title="Page not found" />
      <div className="grid justify-items-start gap-6 pl-2.5 max-md:pl-0">
        <p className="text-body text-muted-foreground">There is nothing at this address.</p>
        <Button asChild variant="outline">
          <Link to="/">Back to the overview</Link>
        </Button>
      </div>
    </>
  );
}
