import { IconButton } from "@/components/ui/hint";
import { PaginationState } from "@tanstack/react-table";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";

interface GridPaginationProps {
  pagination: PaginationState;
  setPagination: (updater: (prev: PaginationState) => PaginationState) => void;
  pageCount: number;
}

export default function GridPagination({
  pagination,
  setPagination,
  pageCount,
}: GridPaginationProps) {
  return (
    <div className="flex items-center justify-end">
      <div className="flex items-center space-x-6 lg:space-x-8">
        <div className="flex w-[100px] items-center justify-center text-sm font-medium">
          Page {pagination.pageIndex + 1} of {pageCount}
        </div>
        <div className="flex items-center space-x-2">
          <IconButton
            label="First page"
            delay={600}
            variant="outline"
            className="hidden h-8 w-8 p-0 sm:flex"
            wrapperClassName="hidden sm:inline-flex"
            onClick={() => setPagination((prev) => ({ ...prev, pageIndex: 0 }))}
            disabled={pagination.pageIndex === 0}
          >
            <ChevronsLeft />
          </IconButton>
          <IconButton
            label="Previous page"
            delay={600}
            variant="outline"
            className="h-8 w-8 p-0"
            onClick={() =>
              setPagination((prev) => ({
                ...prev,
                pageIndex: Math.max(0, prev.pageIndex - 1),
              }))
            }
            disabled={pagination.pageIndex === 0}
          >
            <ChevronLeft />
          </IconButton>
          <IconButton
            label="Next page"
            delay={600}
            variant="outline"
            className="h-8 w-8 p-0"
            onClick={() =>
              setPagination((prev) => ({
                ...prev,
                pageIndex: Math.min(pageCount - 1, prev.pageIndex + 1),
              }))
            }
            disabled={pagination.pageIndex === pageCount - 1}
          >
            <ChevronRight />
          </IconButton>
          <IconButton
            label="Last page"
            delay={600}
            variant="outline"
            className="hidden h-8 w-8 p-0 sm:flex"
            wrapperClassName="hidden sm:inline-flex"
            onClick={() =>
              setPagination((prev) => ({ ...prev, pageIndex: pageCount - 1 }))
            }
            disabled={pagination.pageIndex === pageCount - 1}
          >
            <ChevronsRight />
          </IconButton>
        </div>
      </div>
    </div>
  );
}
