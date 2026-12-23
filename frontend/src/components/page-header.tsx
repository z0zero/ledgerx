import { SandboxHint } from "@/components/sandbox-hint";

/** The top of every page, including the space below it. Also names the browser tab. */
export function PageHeader({ title }: { title: string }) {
  return (
    <div className="flex items-center justify-between gap-6 pb-9.75 pl-2.5 max-md:px-0 max-md:pb-6">
      <title>{`${title} · LedgerX`}</title>
      <h1 className="text-title font-semibold tracking-[-0.01em]">{title}</h1>
      {/* The bar at the top of the shell shows it on phones. */}
      <SandboxHint className="max-md:hidden" />
    </div>
  );
}
