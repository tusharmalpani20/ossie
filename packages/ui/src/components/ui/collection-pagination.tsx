import { useId } from "react";
import { PageDirectionButton } from "./page-direction-button";
import { Button } from "./button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

type Props = { total: number; page: number; pageSize: number; onPage: (page: number) => void; onPageSize?: (size: number) => void; disabled?: boolean; ariaLabel?: string };

export function CollectionPagination({ total, page, pageSize, onPage, onPageSize, disabled = false, ariaLabel = "Result pages" }: Props) {
  const sizeId = useId();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const first = total ? (page - 1) * pageSize + 1 : 0;
  const last = Math.min(page * pageSize, total);
  const pageChoices = [...new Set([1, pageCount, ...Array.from({ length: 5 }, (_, index) => page + index - 2)].filter(value => value >= 1 && value <= pageCount))].sort((a, b) => a - b);
  return <nav aria-label={ariaLabel} className="mt-4 grid grid-cols-1 items-center gap-4 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
    <div><p role="status" className="text-sm">Showing {first}–{last} of {total}</p><p className="text-xs text-[var(--muted-ink)]">Page {page} of {pageCount}</p></div>
    <div className="flex items-center justify-self-center gap-2 lg:col-start-2"><PageDirectionButton direction="previous" disabled={disabled || page <= 1} onClick={() => onPage(page - 1)} />
      <div className="hidden items-center gap-2 lg:flex">{pageChoices.map((value, index) => <span className="flex items-center gap-2" key={value}>{index > 0 && value - pageChoices[index - 1]! > 1 && <span aria-hidden="true">…</span>}<Button variant={value === page ? "default" : "neutral"} aria-label={`Page ${value}`} aria-current={value === page ? "page" : undefined} disabled={disabled} onClick={() => onPage(value)}>{value}</Button></span>)}</div>
      <PageDirectionButton direction="next" disabled={disabled || page >= pageCount} onClick={() => onPage(page + 1)} /></div>
    {onPageSize && <div className="flex items-center justify-self-end gap-2"><label htmlFor={sizeId} className="text-sm">Per page</label><Select value={pageSize} disabled={disabled} onValueChange={value => { if (value === 25 || value === 50 || value === 100) onPageSize(value); }}><SelectTrigger id={sizeId} className="w-24"><SelectValue>{pageSize}</SelectValue></SelectTrigger><SelectContent>{[25, 50, 100].map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}</SelectContent></Select></div>}
  </nav>;
}
