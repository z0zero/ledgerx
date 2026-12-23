import { Check, X } from "lucide-react";
import { SectionHeading } from "@/components/section-heading";
import { SegmentBar, SegmentLegend } from "@/components/segment-bar/segment-bar";
import { StatusDisc, StatusLabel } from "@/components/status";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Section } from "@/features/playground/section";
import { checkSummary, presentCheck } from "@/features/simulation/checks";
import { observedSegments } from "@/features/simulation/segments";
import type { SimulationRun } from "@/lib/api/types";

/** The proof: what was predicted before the run next to what the ledger says after it. */
export function ExpectedVersusActual({ run }: { run: SimulationRun }) {
  const { segments, legend, label } = observedSegments(run);
  const summary = checkSummary(run);
  const hasFailures = run.checks.some(({ passed }) => passed === false);
  return (
    <Section>
      <SectionHeading
        title="Expected vs. actual"
        aside={
          summary && (
            <StatusLabel tone={hasFailures ? "danger" : "success"} icon={hasFailures ? X : Check}>
              {summary}
            </StatusLabel>
          )
        }
      />
      {segments.length > 0 && (
        <div className="mt-5 grid gap-6 px-1.5">
          <SegmentBar segments={segments} label={label} />
          <SegmentLegend items={legend} />
        </div>
      )}
      <Table caption="Expected vs. actual" className="mt-9 max-md:mt-4 @xl:table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead className="w-1/2">Check</TableHead>
            <TableHead>Expected</TableHead>
            <TableHead>Actual</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {run.checks.map((check) => (
            <CheckRow key={check.code} {...presentCheck(check)} />
          ))}
        </TableBody>
      </Table>
    </Section>
  );
}

function CheckRow({ label, expected, actual, verdict }: ReturnType<typeof presentCheck>) {
  return (
    <TableRow>
      <TableCell>
        <span className="flex items-center gap-4">
          <span className="w-6 shrink-0">
            {verdict && <StatusDisc tone={verdict.tone} icon={verdict.icon} />}
          </span>
          {label}
          {verdict && <span className="sr-only">{verdict.label}</span>}
        </span>
      </TableCell>
      {/* In a narrow container the prediction moves below the result, so both numbers can be compared at a glance. */}
      <TableCell className="tabular-nums @max-xl:order-last @max-xl:col-span-2 @max-xl:flex @max-xl:justify-between @max-xl:gap-4 @max-xl:pl-10 @max-xl:text-label @max-xl:text-muted-foreground">
        <span aria-hidden className="@xl:hidden">
          Expected
        </span>
        {expected}
      </TableCell>
      <TableCell className="tabular-nums @max-xl:text-right">{actual}</TableCell>
    </TableRow>
  );
}
