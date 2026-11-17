import { useId } from "react";
import { PageDirectionButton } from "./page-direction-button";
import { Button } from "./button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

type Props = { total: number; page: number; pageSize: number; onPage: (page: number) => void; onPageSize?: (size: number) => void; disabled?: boolean; ariaLabel?: string; compact?: boolean };

export function CollectionPagination({ total, page, pageSize, onPage, onPageSize, disabled = false, ariaLabel = "Result pages", compact = false }: Props) {
  const sizeId = useId();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const first = total ? (page - 1) * pageSize + 1 : 0;
  const last = Math.min(page * pageSize, total);
  const pageChoices = [...new Set([1, pageCount, ...Array.from({ length: 5 }, (_, index) => page + index - 2)].filter(value => value >= 1 && value <= pageCount))].sort((a, b) => a - b);
  return <nav aria-label={ariaLabel} className="collection-pagination mt-4" data-compact={compact || undefined}>
    <div className="collection-pagination-layout">
    <div><p role="status" className={compact ? "text-xs" : "text-sm"}>{compact ? <span className="sr-only">Showing </span> : "Showing "}{first}–{last} of {total}</p><p className={compact ? "sr-only" : "text-xs text-[var(--muted-ink)]"}>Page {page} of {pageCount}</p></div>
    <div className="collection-pagination-directions flex items-center justify-self-center gap-2"><PageDirectionButton direction="previous" disabled={disabled || page <= 1} onClick={() => onPage(page - 1)} />
      <div className="collection-pagination-pages items-center gap-2">{pageChoices.map((value, index) => <span className="collection-pagination-page flex items-center gap-2" data-current={value === page} key={value}>{index > 0 && value - pageChoices[index - 1]! > 1 && <span aria-hidden="true">…</span>}<Button variant={value === page ? "default" : "neutral"} aria-label={`Page ${value}`} aria-current={value === page ? "page" : undefined} disabled={disabled} onClick={() => onPage(value)}>{value}</Button></span>)}</div>
      <PageDirectionButton direction="next" disabled={disabled || page >= pageCount} onClick={() => onPage(page + 1)} /></div>
    {onPageSize && <div className="collection-pagination-size flex items-center justify-self-end gap-2"><label htmlFor={sizeId} className={compact ? "sr-only" : "text-sm"}>Per page</label><Select value={pageSize} disabled={disabled} onValueChange={value => { if (value === 25 || value === 50 || value === 100) onPageSize(value); }}><SelectTrigger id={sizeId} className={compact ? "w-[72px] gap-1 px-2" : "w-24"}><SelectValue>{pageSize}</SelectValue></SelectTrigger><SelectContent>{[25, 50, 100].map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}</SelectContent></Select></div>}
    </div>
  </nav>;
}
