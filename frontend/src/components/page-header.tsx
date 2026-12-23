import { SandboxHint } from "@/components/sandbox-hint";
import { OutdatedNotice } from "@/components/states";
import { describeError } from "@/lib/api/client";
import { useRefreshFailure } from "@/lib/api/use-refresh-failure";

/**
 * The top of every page, including the space below it. Also names the browser tab, and says when anything on the page could not be
 * loaded again.
 */
export function PageHeader({ title }: { title: string }) {
  const failure = useRefreshFailure();
  return (
    <div className="flex items-center justify-between gap-x-6 gap-y-3 pb-9.75 pl-2.5 max-md:flex-wrap max-md:px-0 max-md:pb-6">
      <title>{`${title} · LedgerX`}</title>
      <h1 className="text-title font-semibold tracking-[-0.01em]">{title}</h1>
      {failure && (
        // Next to the title it must not need more height than the title, so the page below stays where it is.
        <div role="alert" className="min-w-0 grow text-balance max-md:basis-full md:-my-2">
          <OutdatedNotice>{`${describeError(failure).title}. This page may be out of date.`}</OutdatedNotice>
        </div>
      )}
      {/* The bar at the top of the shell shows it on phones. */}
      <SandboxHint className="max-md:hidden" />
    </div>
  );
}
