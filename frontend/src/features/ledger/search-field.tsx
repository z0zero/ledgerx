import { useEffect, useEffectEvent, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { LONGEST_QUERY } from "@/features/ledger/ledger-view";

const DELAY_MS = 300;

interface SearchFieldProps {
  /** What the results on the page belong to. */
  value: string;
  onSearch: (text: string) => void;
}

/** Searches while somebody types, but not after every single key. */
export function SearchField({ value, onSearch }: SearchFieldProps) {
  // What was typed since the last search.
  const [draft, setDraft] = useState<string>();
  const search = useEffectEvent(onSearch);

  if (draft === value) {
    setDraft(undefined);
  }

  useEffect(() => {
    if (draft === undefined) {
      return;
    }
    const timer = setTimeout(() => search(draft), DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft]);

  return (
    <div className="relative min-w-0 grow basis-72 max-lg:basis-full">
      <Search
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-4 my-auto size-5.5 text-muted-foreground"
        strokeWidth={1.75}
      />
      <Input
        type="search"
        aria-label="Search"
        placeholder="Search notes and IDs"
        maxLength={LONGEST_QUERY}
        value={draft ?? value}
        // Pasted cells of a spreadsheet bring tabs along, which the API refuses.
        onChange={(event) => setDraft(event.currentTarget.value.replace(/\p{Cc}/gu, " "))}
        className="h-11 pl-12.5 text-label"
      />
    </div>
  );
}
