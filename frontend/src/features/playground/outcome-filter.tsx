import { useId } from "react";
import type { Outcome } from "@/lib/api/types";
import { formatCount } from "@/lib/format";

export type OutcomeChoice = Outcome | "ALL";

interface OutcomeFilterProps {
  options: { value: OutcomeChoice; label: string; count: number }[];
  value: OutcomeChoice;
  onChange: (value: OutcomeChoice) => void;
}

export function OutcomeFilter({ options, value, onChange }: OutcomeFilterProps) {
  const name = useId();
  return (
    <fieldset className="-mx-1.5 flex flex-wrap gap-1">
      <legend className="sr-only">Show</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className="relative flex h-10 items-center gap-2 rounded-control px-3.5 text-label text-muted-foreground outline-indigo transition-colors duration-150 hover:text-foreground has-checked:bg-selected has-checked:text-foreground has-focus-visible:outline-2 touch:min-h-touch"
        >
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
          {option.label} <span className="tabular-nums">{formatCount(option.count)}</span>
        </label>
      ))}
    </fieldset>
  );
}
