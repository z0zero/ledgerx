import { X } from "lucide-react";
import { Unavailable } from "@/components/unavailable";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { searchOf, withFilter, type LedgerView } from "@/features/ledger/ledger-view";
import { SearchField } from "@/features/ledger/search-field";
import { useAccountName, useRunName, type FilterName } from "@/features/ledger/use-filter-names";
import type { Uuid } from "@/lib/api/types";

interface JournalFiltersProps {
  view: LedgerView;
  /** Typing replaces the history entry, everything else adds one. */
  onChange: (view: LedgerView, options?: { replace: boolean }) => void;
  /** Like `onChange`, for the filters that disappear when they are removed. */
  onRemove: (view: LedgerView) => void;
}

export function JournalFilters({ view, onChange, onRemove }: JournalFiltersProps) {
  return (
    <div role="search" aria-label="Transactions" className="flex flex-wrap gap-3 px-inset">
      <SearchField
        value={view.query}
        onSearch={(query) => onChange(withFilter(view, { query }), { replace: true })}
      />
      <FilterSelect
        label="Status"
        everything="Any status"
        options={{ POSTED: "Posted", DECLINED: "Declined" }}
        value={view.status}
        onChange={(status) => onChange(withFilter(view, { status }))}
      />
      <FilterSelect
        label="Type"
        everything="Any type"
        options={{ TRANSFER: "Transfers", TOP_UP: "Sandbox funding" }}
        value={view.type}
        onChange={(type) => onChange(withFilter(view, { type }))}
      />
      <FilterSelect
        label="Source"
        everything="Any source"
        options={{ WALLETS: "My wallets", SIMULATIONS: "Simulations" }}
        value={view.source}
        onChange={(source) => onChange(withFilter(view, { source }))}
      />
      {view.run && (
        <RunFilter
          key={view.run}
          run={view.run}
          rest={withFilter(view, { run: undefined })}
          onRemove={onRemove}
        />
      )}
      {view.account && (
        <AccountFilter
          key={view.account}
          account={view.account}
          rest={withFilter(view, { account: undefined })}
          onRemove={onRemove}
        />
      )}
    </div>
  );
}

const ANY = "ANY";

interface FilterSelectProps<Option extends string> {
  label: string;
  /** What it says while it does not filter. */
  everything: string;
  options: Record<Option, string>;
  value: Option | undefined;
  onChange: (value: Option | undefined) => void;
}

function FilterSelect<Option extends string>({
  label,
  everything,
  options,
  value,
  onChange,
}: FilterSelectProps<Option>) {
  const isOption = (candidate: string): candidate is Option => candidate in options;
  return (
    <Select value={value ?? ANY} onValueChange={(next) => onChange(isOption(next) ? next : undefined)}>
      <SelectTrigger
        aria-label={label}
        className="h-11 w-auto gap-2 pr-2.5 pl-4 text-label max-md:grow max-md:basis-2/5"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ANY}>{everything}</SelectItem>
        {Object.entries<string>(options).map(([option, text]) => (
          <SelectItem key={option} value={option}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface LinkedFilterProps {
  /** What the transactions belong to. */
  what: string;
  /** The view without this filter. */
  rest: LedgerView;
  onRemove: (rest: LedgerView) => void;
}

function RunFilter({ run, ...props }: Omit<LinkedFilterProps, "what"> & { run: Uuid }) {
  return <LinkedFilter what="simulation run" {...useRunName(run)} {...props} />;
}

function AccountFilter({ account, ...props }: Omit<LinkedFilterProps, "what"> & { account: Uuid }) {
  return <LinkedFilter what="wallet" {...useAccountName(account)} {...props} />;
}

/** Comes from a link and can only be taken away. */
function LinkedFilter({ what, name, isMissing, rest, onRemove }: LinkedFilterProps & FilterName) {
  if (isMissing) {
    return <Unavailable what={what} to={{ search: searchOf(rest) }} />;
  }
  if (!name) {
    return <Skeleton className="h-11 w-80 max-w-full touch:min-h-touch" />;
  }
  return (
    <span className="inline-flex h-11 max-w-full items-center rounded-control bg-highlight pl-4 text-label touch:min-h-touch">
      <span className="truncate">{name}</span>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Remove filter ${name}`}
        onClick={() => onRemove(rest)}
        className="text-foreground"
      >
        <X aria-hidden className="size-5" />
      </Button>
    </span>
  );
}
