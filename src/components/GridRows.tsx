import { Children, type ReactNode } from 'react';

/**
 * Groups grid cells into ARIA rows (role="grid" > role="row" > role="gridcell").
 * Rows use display: contents so the parent CSS grid layout is unchanged.
 */
export function GridRows({ cols, children }: { cols: number; children: ReactNode }) {
  const cells = Children.toArray(children);
  const rows: ReactNode[][] = [];
  for (let i = 0; i < cells.length; i += cols) rows.push(cells.slice(i, i + cols));
  return (
    <>
      {rows.map((row, r) => (
        <div key={r} role="row" style={{ display: 'contents' }}>
          {row}
        </div>
      ))}
    </>
  );
}
