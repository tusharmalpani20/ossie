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
  hideKeyboardHelp?: boolean;
  rowGap?: number;
  columns?: number;
  fill?: boolean;
};

const action = 'button,a[href],input:not([type="hidden"]),select,textarea,summary,[contenteditable="true"],:is([role="button"],[role="link"],[role="checkbox"],[role="radio"],[role="switch"],[role="tab"],[role="menuitem"])[tabindex]';
const interactive = `${action},[tabindex]`;

function rowAction(row: HTMLElement, sequential = false) {
  return Array.from(row.querySelectorAll<HTMLElement>(interactive)).find(element =>
    !element.matches(":disabled") && !element.closest('[hidden],[inert],[aria-hidden="true"]') &&
    (sequential || !element.closest('[aria-disabled="true"]')) &&
    element.getClientRects().length > 0 && !["hidden", "collapse"].includes(getComputedStyle(element).visibility) &&
    (sequential ? element.tabIndex >= 0 || element.isContentEditable && !element.hasAttribute("tabindex")
      : element.tabIndex >= 0 || element.matches(action)));
}

/** Server pagination bounds fetched data; this viewport bounds mounted rows. */
export function VirtualList<T>({ items, getKey, renderItem, label, total, offset = 0, resetKey, hideKeyboardHelp = true, rowGap = 12, columns = 1, fill = false }: VirtualListProps<T>) {
  const viewport = useRef<HTMLDivElement>(null);
  const helpId = useId();
  const rows = useRef(new Map<string, HTMLDivElement>());
  const [activeKey, setActiveKey] = useState<string | null>(items[0] !== undefined ? getKey(items[0]) : null);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const activeIndex = Math.max(0, items.findIndex(item => getKey(item) === activeKey));
  const focusedIndex = items.findIndex(item => getKey(item) === focusedKey);
  const virtualizer = useVirtualizer({
    count: items.length,
    lanes: columns,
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
    const root = viewport.current;
    if (!root) return;
    const entryKey = items[activeIndex] !== undefined ? getKey(items[activeIndex]!) : null;
    const sync = () => {
      for (const [key, row] of rows.current) {
        // Nested actions already provide their own Tab stops. Retain a roving
        // fallback only for rows without one, including disabled-only rows.
        const tabIndex = key === entryKey && !rowAction(row, true) ? 0 : -1;
        if (row.tabIndex !== tabIndex) row.tabIndex = tabIndex;
      }
    };
    sync();
    // Child components can change their controls without rerendering this list.
    const observer = new MutationObserver(records => {
      // Our own wrapper tabindex writes do not change any child action.
      if (records.some(record => record.attributeName !== "tabindex" ||
        !(record.target as HTMLElement).hasAttribute("data-virtual-row"))) sync();
    });
    observer.observe(root, { subtree: true, childList: true, attributes: true,
      attributeFilter: ["disabled", "aria-disabled", "tabindex", "hidden", "inert", "href", "type", "contenteditable", "style", "class", "aria-hidden"] });
    window.addEventListener("resize", sync);
    return () => { observer.disconnect(); window.removeEventListener("resize", sync); };
  });
  useLayoutEffect(() => {
    if (previousReset.current === resetKey) return;
    previousReset.current = resetKey;
    const hadFocus = viewport.current?.contains(document.activeElement);
    setActiveKey(items[0] !== undefined ? getKey(items[0]) : null);
    setFocusedKey(null); setFocusTarget(null);
    virtualizer.scrollToOffset(0);
    // Preserve collection focus during explicit paging, but never take search focus.
    if (hadFocus) viewport.current?.focus({ preventScroll: true });
  }, [resetKey, items, getKey, virtualizer]);
  useEffect(() => {
    if (!focusTarget) return;
    const row = rows.current.get(focusTarget);
    if (!row) return;
    const target = rowAction(row) ?? row;
    target.focus({ preventScroll: true });
    // The virtualizer reveals the row inside this list. Reveal the action
    // through outer page/dialog clips too, including an already focused row.
    target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    setFocusTarget(null);
  }, [focusTarget, virtualizer.getVirtualItems()]);
  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    // Arrow/Home/End retain their normal meaning inside text and choice controls.
    if (target.closest('input,textarea,select,[contenteditable="true"],[role="combobox"],[role="slider"],[role="spinbutton"],[role="menu"]')) return;
    const row = target.closest<HTMLElement>("[data-virtual-row]");
    const index = row ? items.findIndex(item => getKey(item) === row.dataset.virtualRow) : activeIndex;
    let next: number;
    if (event.key === "ArrowDown") next = Math.min(items.length - 1, index + columns);
    else if (event.key === "ArrowUp") next = Math.max(0, index - columns);
    else if (columns > 1 && event.key === "ArrowRight") next = Math.min(items.length - 1, index + 1);
    else if (columns > 1 && event.key === "ArrowLeft") next = Math.max(0, index - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    else if (event.key === "Enter" && target === row) { rowAction(row)?.click(); event.preventDefault(); return; }
    else return;
    if (items[next] === undefined) return;
    event.preventDefault();
    const key = getKey(items[next]);
    setActiveKey(key); setFocusTarget(key);
    virtualizer.scrollToIndex(next, { align: "auto" });
  }
  return <div style={fill ? { display: "flex", flexDirection: "column", minHeight: 0, flex: "1 1 auto" } : undefined}>
    <p id={helpId} className={hideKeyboardHelp ? "sr-only" : "mb-2 text-xs text-[var(--muted-ink)]"}>{columns > 1 ? "Use Arrow keys or Home/End to reach every result." : "Use Up/Down or Home/End to reach every result."} Enter opens a focused row. Tab moves between actions or leaves the list.</p>
    <div ref={viewport} role="list" aria-label={label} aria-describedby={helpId} tabIndex={-1}
      className="relative overflow-auto rounded-base focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
      style={{ maxHeight: fill ? "none" : "var(--virtual-list-max-height, min(480px,60dvh))", height: fill ? 0 : Math.min(480, virtualizer.getTotalSize()), ...(fill ? { flex: "1 1 auto", minHeight: 0 } : {}) }}
      onKeyDown={keyDown} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusedKey(null); }}>
      <div style={{ height: virtualizer.getTotalSize(), position: "relative", width: "100%" }}>
        {virtualizer.getVirtualItems().map(item => {
          const value = items[item.index]!;
          const key = getKey(value);
          return <div key={key} data-index={item.index} data-virtual-row={key} role="listitem" aria-posinset={offset + item.index + 1} aria-setsize={total ?? -1}
            tabIndex={-1}
            ref={element => { if (element) rows.current.set(key, element); else rows.current.delete(key); virtualizer.measureElement(element); }}
            onFocusCapture={() => { setActiveKey(key); setFocusedKey(key); }}
            className="absolute top-0 left-0 w-full focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px]"
            style={{ transform: `translateY(${item.start}px)`, paddingBottom: rowGap, ...(columns > 1 ? { left: `${item.lane * 100 / columns}%`, width: `${100 / columns}%`, paddingInline: 6 } : {}) }}>
            {renderItem(value, item.index)}
          </div>;
        })}
      </div>
    </div>
  </div>;
}
