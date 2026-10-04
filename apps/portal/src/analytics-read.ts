export type AnalyticsReadDeadline = (expire: () => void) => () => void;
export const defaultAnalyticsDeadline: AnalyticsReadDeadline = expire => {
  const timer = setTimeout(expire, 30_000);
  return () => clearTimeout(timer);
};
export async function abortableAnalyticsRead<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) throw new Error('Analytics read cancelled.');
  let rejectAbort!: (error: Error) => void;
  const cancelled = new Promise<never>((_resolve, reject) => { rejectAbort = reject; });
  const cancel = () => rejectAbort(new Error('Analytics read cancelled.'));
  signal.addEventListener('abort', cancel, { once: true });
  try { return await Promise.race([pending, cancelled]); }
  finally { signal.removeEventListener('abort', cancel); }
}
