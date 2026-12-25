import { ErrorState } from "@/components/states";

/** A page that crashed or could not be loaded, for example because a new version was deployed in the meantime. */
export function RouteError() {
  return (
    <ErrorState
      title="This page could not be shown"
      detail="Something unexpected happened. Your data is not affected."
      onRetry={() => window.location.reload()}
    />
  );
}
