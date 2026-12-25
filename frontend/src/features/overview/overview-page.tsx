import { PageHeader } from "@/components/page-header";
import { FeaturedSimulation } from "@/features/overview/featured-simulation";
import { KeyFigures } from "@/features/overview/key-figures";
import { RecentActivity } from "@/features/overview/recent-activity";

export function Component() {
  return (
    <>
      <PageHeader
        title="Overview"
        description="Simulate transfers with virtual funds and explore how LedgerX protects transaction integrity."
      />
      <KeyFigures />
      <div className="mt-8">
        <FeaturedSimulation />
      </div>
      <RecentActivity />
    </>
  );
}
