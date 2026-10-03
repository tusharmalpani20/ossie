import { defaultRangeExtractor, measureElement, useVirtualizer, type Range } from "@tanstack/react-virtual";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type VirtualListProps<T> = {
  items: T[];
  getKey: (item: T) => string;
  renderItem: (item: T, index: number) => ReactNode;
  label: string;
  total?: number;
  offset?: number;
  resetKey: string;
};

const interactive = 'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]';

/** Server pagination bounds fetched data; this viewport bounds mounted rows. */
export function VirtualList<T>({ items, getKey, renderItem, label, total, offset = 0, resetKey }: VirtualListProps<T>) {
  const viewport = useRef<HTMLDivElement>(null);
  const helpId = useId();
  const rows = useRef(new Map<string, HTMLDivElement>());
  const [activeKey, setActiveKey] = useState<string | null>(items[0] ? getKey(items[0]) : null);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const activeIndex = Math.max(0, items.findIndex(item => getKey(item) === activeKey));
  const focusedIndex = items.findIndex(item => getKey(item) === focusedKey);
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => viewport.current,
    estimateSize: () => 140,
    // Responsive hidden ancestors report zero. Keep a positive estimate so the
    // viewport can mount and measure its rows again when it becomes visible.
    measureElement: (element, entry, instance) => measureElement(element, entry, instance) || 140,
    overscan: 3,
    getItemKey: index => getKey(items[index]!),
    // Retain the keyboard entry point and any actually focused row when scrolling.
    rangeExtractor: useCallback((range: Range) => [...new Set([...defaultRangeExtractor(range), activeIndex, focusedIndex].filter(index => index >= 0 && index < range.count))].sort((a, b) => a - b), [activeIndex, focusedIndex]),
  });
  const previousReset = useRef(resetKey);
  useLayoutEffect(() => {
    if (previousReset.current === resetKey) return;
    previousReset.current = resetKey;
    const hadFocus = viewport.current?.contains(document.activeElement);
    setActiveKey(items[0] ? getKey(items[0]) : null);
    setFocusedKey(null); setFocusTarget(null);
    virtualizer.scrollToOffset(0);
    // Preserve collection focus during explicit paging, but never take search focus.
    if (hadFocus) viewport.current?.focus({ preventScroll: true });
  }, [resetKey, items, getKey, virtualizer]);
  useEffect(() => {
    if (!focusTarget) return;
    const row = rows.current.get(focusTarget);
    if (!row) return;
    const target = row.querySelector<HTMLElement>(interactive) ?? row;
    target.focus({ preventScroll: true });
    setFocusTarget(null);
  }, [focusTarget, virtualizer.getVirtualItems()]);
  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    // Arrow/Home/End retain their normal meaning inside text and choice controls.
    if (target.closest('input,textarea,select,[contenteditable="true"],[role="combobox"],[role="slider"],[role="spinbutton"],[role="menu"]')) return;
    const row = target.closest<HTMLElement>("[data-virtual-row]");
    const index = row ? items.findIndex(item => getKey(item) === row.dataset.virtualRow) : activeIndex;
    let next: number;
    if (event.key === "ArrowDown") next = Math.min(items.length - 1, index + 1);
    else if (event.key === "ArrowUp") next = Math.max(0, index - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    else if (event.key === "Enter" && target === row) { row.querySelector<HTMLElement>(interactive)?.click(); event.preventDefault(); return; }
    else return;
    if (!items[next]) return;
    event.preventDefault();
    const key = getKey(items[next]);
    setActiveKey(key); setFocusTarget(key);
    virtualizer.scrollToIndex(next, { align: "auto" });
  }
  return <div>
    <p id={helpId} className="mb-2 text-xs text-[var(--muted-ink)]">Use Up/Down or Home/End to reach every result. Enter opens a focused row. Tab moves between actions or leaves the list.</p>
    <div ref={viewport} role="list" aria-label={label} aria-describedby={helpId} tabIndex={-1}
      className="relative overflow-auto rounded-base focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
      style={{ maxHeight: "var(--virtual-list-max-height, min(480px,60dvh))", height: Math.min(480, virtualizer.getTotalSize()) }}
      onKeyDown={keyDown} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusedKey(null); }}>
      <div style={{ height: virtualizer.getTotalSize(), position: "relative", width: "100%" }}>
        {virtualizer.getVirtualItems().map(item => {
          const value = items[item.index]!;
          const key = getKey(value);
          return <div key={key} data-index={item.index} data-virtual-row={key} role="listitem" aria-posinset={offset + item.index + 1} aria-setsize={total ?? -1}
            tabIndex={item.index === activeIndex ? 0 : -1}
            ref={element => { if (element) rows.current.set(key, element); else rows.current.delete(key); virtualizer.measureElement(element); }}
            onFocusCapture={() => { setActiveKey(key); setFocusedKey(key); }}
            className="absolute top-0 left-0 w-full pb-3 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px]"
            style={{ transform: `translateY(${item.start}px)` }}>
            {renderItem(value, item.index)}
          </div>;
        })}
      </div>
    </div>
  </div>;
}
