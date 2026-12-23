import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { flushSync } from "react-dom";
import { SectionHeading } from "@/components/section-heading";
import { StatusLabel } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { OutcomeFilter, type OutcomeChoice } from "@/features/playground/outcome-filter";
import { Section } from "@/features/playground/section";
import { outcomeGroups, presentOutcome, requestName } from "@/features/simulation/outcomes";
import type { SimulatedRequest, SimulationRun } from "@/lib/api/types";
import { formatCount, formatDuration, formatRupiah } from "@/lib/format";

/** More rows push everything below them out of sight. */
const SHORT_LIST = 8;

interface RequestDetailsProps {
  run: SimulationRun;
  /** The sequence of the request that is open in the inspector. */
  selected: number | undefined;
  onSelect: (sequence: number | undefined) => void;
}

export function RequestDetails({ run, selected, onSelect }: RequestDetailsProps) {
  const section = useRef<HTMLElement>(null);
  const [choice, setChoice] = useState<OutcomeChoice>("ALL");
  // A link can lead to a request further down.
  const [isComplete, setIsComplete] = useState(selected !== undefined && selected > SHORT_LIST);

  const groups = outcomeGroups(run);
  // Another run may not have this outcome.
  const group = groups.find(({ outcome }) => outcome === choice);
  const requests = group?.requests ?? run.requests;
  const isLong = requests.length > SHORT_LIST;

  function toggleList() {
    flushSync(() => setIsComplete(!isComplete));
    if (isComplete) {
      section.current?.scrollIntoView({ block: "start" });
    }
  }

  return (
    <Section ref={section}>
      <SectionHeading
        title="Request details"
        aside={
          run.requests.length > SHORT_LIST &&
          groups.length > 1 && (
            <OutcomeFilter
              options={[
                { value: "ALL", label: "All", count: run.requests.length },
                ...groups.map(({ outcome, label, requests }) => ({
                  value: outcome,
                  label,
                  count: requests.length,
                })),
              ]}
              value={group?.outcome ?? "ALL"}
              onChange={setChoice}
            />
          )
        }
      />
      <Table caption="Request details" className="mt-9 max-md:mt-3 @xl:table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead className="w-[26%] @4xl:w-[19.7%]">Request</TableHead>
            <TableHead className="w-[25%] @4xl:w-[17.6%]">Amount</TableHead>
            <TableHead className="w-[30%] @4xl:w-[19.5%]">Status</TableHead>
            <TableHead className="hidden w-[23.6%] @4xl:table-cell">Reason</TableHead>
            <TableHead>Duration</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(isComplete ? requests : requests.slice(0, SHORT_LIST)).map((request) => (
            <RequestRow
              key={request.sequence}
              request={request}
              name={requestName(request, run)}
              isSelected={request.sequence === selected}
              onSelect={onSelect}
            />
          ))}
        </TableBody>
      </Table>
      {isLong && (
        <Button variant="link" size="compact" onClick={toggleList} className="mt-3 ml-1.5">
          {isComplete ? "Show fewer" : `Show all ${formatCount(requests.length)} requests`}
        </Button>
      )}
    </Section>
  );
}

interface RequestRowProps {
  request: SimulatedRequest;
  name: string;
  isSelected: boolean;
  onSelect: (sequence: number | undefined) => void;
}

function RequestRow({ request, name, isSelected, onSelect }: RequestRowProps) {
  const { sequence, amount, outcome, reason, durationMs } = request;
  const { tone, icon, label } = presentOutcome(outcome);
  return (
    <TableRow
      selected={isSelected}
      onClick={({ currentTarget }) => {
        // Not every browser focuses a clicked button, and the focus has to find its way back from the inspector.
        currentTarget.querySelector("button")?.focus();
        onSelect(isSelected ? undefined : sequence);
      }}
    >
      <TableCell className="@xl:py-2">
        {/* The click is handled by the row. */}
        <button type="button" aria-expanded={isSelected} className="-my-1 w-full rounded-sm py-1 text-left">
          {name}
        </button>
      </TableCell>
      <TableCell className="tabular-nums @max-xl:text-right">
        {amount === null ? "–" : formatRupiah(amount)}
      </TableCell>
      <TableCell className="@max-xl:text-label">
        <StatusLabel tone={tone} icon={icon}>
          {label}
        </StatusLabel>
      </TableCell>
      <TableCell className="hidden py-2 @4xl:table-cell">{reason ?? "–"}</TableCell>
      <TableCell className="tabular-nums @max-xl:text-label @max-xl:text-muted-foreground">
        <span className="flex items-center justify-between gap-4 @max-xl:justify-end">
          {formatDuration(durationMs)}
          <ChevronDown aria-hidden className="mr-4 size-6.5 shrink-0 @max-4xl:hidden" />
        </span>
      </TableCell>
    </TableRow>
  );
}
