import { SectionHeading } from "@/components/section-heading";
import { Reading } from "@/features/system/reading";
import type { SystemMetrics } from "@/lib/api/types";

type Counters = SystemMetrics["transactions"];

const counters: { id: keyof Counters; name: string; explanation: string }[] = [
  { id: "posted", name: "Posted", explanation: "Payments that moved money" },
  { id: "declined", name: "Declined", explanation: "Transfers refused for lack of funds" },
  { id: "replayed", name: "Replayed", explanation: "Repeated requests that did not pay twice" },
  {
    id: "keyConflicts",
    name: "Key conflicts",
    explanation: "Requests that reused the key of another payment",
  },
  {
    id: "rolledBack",
    name: "Rolled back",
    explanation: "Payments undone after a failure, real or simulated",
  },
];

export function TransactionEngine({ transactions }: { transactions: Counters | undefined }) {
  return (
    <section
      aria-label="Transaction engine"
      className="mt-14 @4xl:row-span-6 @4xl:mt-0 @4xl:grid @4xl:grid-rows-subgrid"
    >
      <SectionHeading
        title="Transaction engine"
        aside={<p className="text-label text-muted-foreground">Since server start</p>}
      />
      <dl className="mx-inset mt-3 @4xl:row-span-5 @4xl:mt-0 @4xl:grid @4xl:grid-rows-subgrid">
        {counters.map(({ id, name, explanation }) => (
          <Reading key={id} name={name} count={transactions?.[id]} explanation={explanation} />
        ))}
      </dl>
    </section>
  );
}
