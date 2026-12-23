import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/format";

interface PaginationProps {
  /** Starts at 0, like the pages of the API. */
  page: number;
  size: number;
  totalItems: number;
  onPageChange: (page: number) => void;
}

/** Renders nothing as long as everything fits on one page. */
export function Pagination({ page, size, totalItems, onPageChange }: PaginationProps) {
  const lastPage = Math.max(0, Math.ceil(totalItems / size) - 1);
  if (page === 0 && lastPage === 0) {
    return null;
  }
  const first = page * size + 1;
  const last = Math.min(totalItems, first + size - 1);
  // A page number from an old link may lie behind the last page.
  const range = page > lastPage ? "0" : `${formatCount(first)} to ${formatCount(last)}`;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-6">
      <p aria-live="polite" className="text-label text-muted-foreground tabular-nums">
        {`${range} of ${formatCount(totalItems)}`}
      </p>
      <div className="flex gap-2.5">
        <Button
          variant="outline"
          size="icon"
          aria-label="Previous page"
          disabled={page === 0}
          onClick={() => onPageChange(Math.min(page - 1, lastPage))}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Next page"
          disabled={page >= lastPage}
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </nav>
  );
}
