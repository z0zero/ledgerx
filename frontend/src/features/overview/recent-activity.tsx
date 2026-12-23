import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { ArrowLink } from "@/components/arrow-link";
import { SectionHeading } from "@/components/section-heading";
import { EmptyState, ErrorState } from "@/components/states";
import { StatusLabel } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { presentActivity } from "@/features/overview/activity";
import { describeError } from "@/lib/api/client";
import { activityQuery } from "@/lib/api/queries";
import type { ActivityItem } from "@/lib/api/types";
import { formatTime, formatTimestamp } from "@/lib/format";
import { cn } from "@/lib/utils";

const LIMIT = 8;

export function RecentActivity() {
  const activity = useQuery(activityQuery(LIMIT));
  return (
    <section className="mt-10.75">
      <SectionHeading title="Recent activity" aside={<ArrowLink to="/ledger">View ledger</ArrowLink>} />
      <div className="mt-4" aria-busy={activity.isPending}>
        {activity.isPending && <ActivitySkeleton />}
        {activity.data && <ActivityList items={activity.data.items} />}
        {activity.isError && !activity.data && (
          <ErrorState {...describeError(activity.error)} onRetry={() => void activity.refetch()} />
        )}
      </div>
    </section>
  );
}

function ActivityList({ items }: { items: ActivityItem[] }) {
  if (items.length === 0) {
    return (
      <EmptyState
        title="Nothing has happened yet."
        action={
          <Button asChild variant="outline">
            <Link to="/wallets">Go to your wallets</Link>
          </Button>
        }
      />
    );
  }
  return (
    <div className="@container px-inset">
      {/* All rows share the columns of the list. In a narrow container each row has two lines of its own instead. */}
      <ul
        aria-label="Recent activity"
        className="@xl:grid @xl:grid-cols-[auto_max-content_minmax(0,1fr)_auto_auto] @xl:gap-x-6 @4xl:grid-cols-[auto_1.04fr_0.69fr_0.445fr_0.445fr_auto] @4xl:gap-x-9"
      >
        {items.map((item) => (
          <li
            key={item.id}
            className="border-b border-divider @xl:col-span-full @xl:grid @xl:grid-cols-subgrid"
          >
            <ActivityRow item={item} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function ActivityRow({ item }: { item: ActivityItem }) {
  const { icon: Icon, title, joint, subject, amount, status, to } = presentActivity(item);
  return (
    <Link
      to={to}
      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-2.5 py-3.5 transition-colors duration-150 hover:bg-card active:bg-highlight/50 @xl:col-span-full @xl:min-h-15 @xl:grid-cols-subgrid @xl:gap-x-[normal] @xl:py-2.5 @xl:pr-3.5 @xl:pl-4"
    >
      <Icon aria-hidden className="size-7.5 @max-xl:row-span-2" strokeWidth={1.5} />
      <span>
        {title}
        <span className="sr-only">{joint}</span>
      </span>
      {/* The status only gets a column when there is room for one that is empty most of the time. */}
      <span className="flex flex-wrap items-center gap-x-4 gap-y-1 @max-xl:order-2 @max-xl:col-start-2 @max-xl:text-label @max-xl:text-muted-foreground @4xl:contents">
        <span className="text-pretty wrap-anywhere">{subject}</span>
        <span className="@4xl:order-1">
          {status && (
            <StatusLabel tone={status.tone} icon={status.icon}>
              {status.label}
            </StatusLabel>
          )}
        </span>
      </span>
      <span
        className={cn(
          "whitespace-nowrap tabular-nums @max-xl:text-right",
          item.flow === "IN" && "font-medium text-success",
          item.status === "DECLINED" && "text-muted-foreground",
        )}
      >
        {amount}
      </span>
      <time
        dateTime={item.occurredAt}
        title={formatTimestamp(item.occurredAt)}
        className="text-right whitespace-nowrap text-muted-foreground tabular-nums @max-xl:order-3 @max-xl:text-label @4xl:order-2"
      >
        {formatTime(item.occurredAt)}
      </time>
    </Link>
  );
}

function ActivitySkeleton() {
  return (
    <div className="@container px-inset">
      {[1, 2, 3].map((row) => (
        <div
          key={row}
          className="flex h-23.25 items-center gap-9 border-b border-divider pr-3.5 pl-4 @xl:h-15.25"
        >
          <Skeleton className="size-7.5" />
          <Skeleton className="h-6 grow" />
        </div>
      ))}
    </div>
  );
}
