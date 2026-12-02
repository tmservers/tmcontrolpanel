import { IconButton } from "@/components/ui/hint";
import { Table } from "@tanstack/react-table";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface DataTablePaginationProps<TData> {
  table: Table<TData>;
  pageSizes?: number[];
}

export function DataTablePagination<TData>({
  table,
  pageSizes = [10, 20, 30, 40, 50],
}: DataTablePaginationProps<TData>) {
  return (
    <div className="flex items-center justify-end">
      <div className="flex max-w-full items-center space-x-6 lg:space-x-8">
        <div className="flex items-center space-x-2">
          <p className="text-xs/relaxed font-medium hidden sm:block">
            Rows per page
          </p>
          <Select
            value={`${table.getState().pagination.pageSize}`}
            onValueChange={(value) => {
              table.setPageSize(Number(value));
            }}
          >
            <SelectTrigger className="w-[70px]">
              <SelectValue placeholder={table.getState().pagination.pageSize} />
            </SelectTrigger>
            <SelectContent side="top" className=" z-9999">
              {pageSizes.map((pageSize) => (
                <SelectItem key={pageSize} value={`${pageSize}`}>
                  {pageSize}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex w-[100px] items-center justify-center text-xs/relaxed font-medium">
          Page{" "}
          {table.getPageCount() > 0
            ? table.getState().pagination.pageIndex + 1
            : table.getPageCount()}{" "}
          of {table.getPageCount()}
        </div>
        <div className="flex items-center space-x-2">
          <IconButton
            label="First page"
            delay={600}
            variant="outline"
            size="icon"
            className="hidden sm:flex"
            wrapperClassName="hidden sm:inline-flex"
            onClick={() => table.setPageIndex(0)}
            disabled={!table.getCanPreviousPage()}
          >
            <ChevronsLeft />
          </IconButton>
          <IconButton
            label="Previous page"
            delay={600}
            variant="outline"
            size="icon"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
          >
            <ChevronLeft />
          </IconButton>
          <IconButton
            label="Next page"
            delay={600}
            variant="outline"
            size="icon"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
          >
            <ChevronRight />
          </IconButton>
          <IconButton
            label="Last page"
            delay={600}
            variant="outline"
            size="icon"
            className="hidden sm:flex"
            wrapperClassName="hidden sm:inline-flex"
            onClick={() => table.setPageIndex(table.getPageCount() - 1)}
            disabled={!table.getCanNextPage()}
          >
            <ChevronsRight />
          </IconButton>
        </div>
      </div>
    </div>
  );
}
