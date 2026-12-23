import { SectionHeading } from "@/components/section-heading";
import { SegmentBar, SegmentLegend } from "@/components/segment-bar/segment-bar";
import { Section } from "@/features/playground/section";
import { expectationOf } from "@/features/simulation/expectation";
import type { SimulationPreview } from "@/lib/api/types";

/** What the server predicts, or why it cannot. */
export function ExpectedOutcome({ preview }: { preview: SimulationPreview }) {
  const { segments, legend, label, basis, finalBalances } = expectationOf(preview);
  return (
    <Section>
      <SectionHeading title="Expected outcome" />
      <div className="mt-1.5 grid gap-6 px-inset">
        <p className="text-subtitle text-muted-foreground">{basis}</p>
        {segments.length > 0 && <SegmentBar segments={segments} label={label} />}
        {legend.length > 0 && <SegmentLegend items={legend} />}
        {finalBalances && <p className="text-label text-muted-foreground">{finalBalances}</p>}
      </div>
    </Section>
  );
}
