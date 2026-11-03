import { useEffect, useRef, useState } from 'react';

export type RetainedCreationState<T> = { value: T | null; listeners: Set<() => void> };
export function createRetainedCreationState<T>(): RetainedCreationState<T> {
  return { value: null, listeners: new Set() };
}

/** Keep an in-progress inline proposal when its canvas gap is replaced. */
export function useRetainedCreationState<T extends object>(retained: RetainedCreationState<T> | undefined, initialize: () => T) {
  const [value, setValue] = useState(() => {
    const initial = retained?.value ?? initialize();
    if (retained) retained.value = initial;
    return initial;
  });
  const current = useRef(value);
  useEffect(() => {
    if (!retained) return;
    const sync = () => {
      if (!retained.value) return;
      current.current = retained.value;
      setValue(retained.value);
    };
    retained.listeners.add(sync);
    sync();
    return () => { retained.listeners.delete(sync); };
  }, [retained]);
  function update(patch: Partial<T>) {
    const next = { ...(retained?.value ?? current.current), ...patch };
    current.current = next;
    if (retained) {
      retained.value = next;
      for (const listener of retained.listeners) listener();
    } else setValue(next);
  }
  return [value, update] as const;
}
