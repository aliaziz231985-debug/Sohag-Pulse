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
        'w-full overflow-x-auto rounded-sm border border-[#C2AE8E] dark:border-[#3A271C] bg-[#FFFFFF] dark:bg-[#1E130D]',
        className
      )}
    >
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-[#3A2115] dark:border-[#4D3426] bg-[#23150E] dark:bg-[#140C08]">
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={cn(
                  'px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-[#FAF7F2] whitespace-nowrap',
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
        <tbody className="divide-y divide-[#E5DAC8] dark:divide-[#3A271C]">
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
                className="transition-colors duration-75 hover:bg-[#FAF7F2] dark:hover:bg-[#291B13]"
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={cn(
                      'px-3.5 py-3 text-[#23150E] dark:text-[#FAF7F2] align-middle',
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
