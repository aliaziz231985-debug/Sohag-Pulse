import React from 'react';
import { cn } from '../../utilities/cn';

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'start' | 'end' | 'center';
  className?: string;
  render: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  emptyState?: React.ReactNode;
  className?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyState,
  className,
}: DataTableProps<T>) {
  return (
    <div
      className={cn(
        'w-full overflow-x-auto rounded-lg border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#21150F]',
        className
      )}
    >
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#4A2C1D] dark:bg-[#2E1A10]">
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={cn(
                  'px-4 py-3 text-xs font-semibold text-[#FFFFFF] whitespace-nowrap',
                  col.align === 'end'
                    ? 'text-end'
                    : col.align === 'center'
                      ? 'text-center'
                      : 'text-start',
                  col.className
                )}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E6DCCB] dark:divide-[#3F2A1E]">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-10 text-center">
                {emptyState}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr
                key={rowKey(row)}
                className="transition-colors duration-150 hover:bg-[#FAF7F2] dark:hover:bg-[#2C1C14]"
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={cn(
                      'px-4 py-3.5 text-[#2B1910] dark:text-[#FFFFFF] align-middle',
                      col.align === 'end'
                        ? 'text-end tabular-nums'
                        : col.align === 'center'
                          ? 'text-center'
                          : 'text-start',
                      col.className
                    )}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
