import { useState } from 'react';

const PAGE_SIZE = 20;

/** Shows a long list 20 rows at a time. */
export function usePaging<T>(rows: T[]) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  return { rows: rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE), current, pages, setPage };
}

export function TablePager({ current, pages, setPage }: { current: number; pages: number; setPage: (page: number) => void }) {
  if (pages <= 1) return null;
  return <div className="stock-pages">
    <button type="button" className="admin-button" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button>
    <span>Page {current + 1} of {pages}</span>
    <button type="button" className="admin-button" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>Next</button>
  </div>;
}
