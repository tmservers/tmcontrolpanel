import { Skeleton } from "../ui/skeleton";
import { TableCell, TableRow } from "../ui/table";

// Placeholder rows shaped like the table they stand in for
export default function TableRowsSkeleton({
  columns,
  rows = 5,
}: {
  columns: number;
  rows?: number;
}) {
  return Array.from({ length: rows }, (_, row) => (
    <TableRow key={row} className="h-12 hover:bg-transparent" aria-hidden>
      {Array.from({ length: columns }, (_, col) => (
        <TableCell key={col} className="px-4">
          {/* Varying widths read as content rather than a grid of bars */}
          <Skeleton className={col % 3 === 0 ? "h-3 w-3/4" : "h-3 w-1/2"} />
        </TableCell>
      ))}
    </TableRow>
  ));
}
