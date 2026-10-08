export type StepScreenshotCaptureReadAction = 'captureStepScreenshotState' | 'captureStepScreenshotPrepare';
export type StepScreenshotCaptureOperationAction = 'captureStepScreenshotTake' | 'captureStepScreenshotCheck'
  | 'captureStepScreenshotRetry' | 'captureStepScreenshotClear' | 'captureStepScreenshotDiscard' | 'captureStepScreenshotReturn';
export type StepScreenshotCaptureCommand = { action: StepScreenshotCaptureReadAction }
  | { action: StepScreenshotCaptureOperationAction; operationId: string };
const reads = ['captureStepScreenshotState', 'captureStepScreenshotPrepare'];
const operations = ['captureStepScreenshotTake', 'captureStepScreenshotCheck', 'captureStepScreenshotRetry',
  'captureStepScreenshotClear', 'captureStepScreenshotDiscard', 'captureStepScreenshotReturn'];
/** Parse before worker readiness/storage yields. A command carries only an expected
 * intent UUID, never caller-claimed Project, target, credentials or pixel authority. */
export function stepScreenshotCaptureCommand(value: unknown): StepScreenshotCaptureCommand {
  const invalid = () => Error('Use a valid screenshot action for its original intent.');
  if (!value || typeof value !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
  const descriptor = Object.getOwnPropertyDescriptor(value, 'action');
  if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value') || typeof descriptor.value !== 'string') throw invalid();
  const action = descriptor.value;
  if (!reads.includes(action) && !operations.includes(action)) throw invalid();
  const keys = reads.includes(action) ? ['action'] : ['action', 'operationId'];
  if (Reflect.ownKeys(value).length !== keys.length || keys.some(key => {
    const field = Object.getOwnPropertyDescriptor(value, key);
    return !field?.enumerable || !Object.hasOwn(field, 'value');
  }) || Reflect.ownKeys(value).some(key => typeof key !== 'string' || !keys.includes(key))) throw invalid();
  if (keys.length === 1) return { action: action as StepScreenshotCaptureReadAction };
  const operationId = Object.getOwnPropertyDescriptor(value, 'operationId')!.value;
  if (typeof operationId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(operationId)) throw invalid();
  return { action: action as StepScreenshotCaptureOperationAction, operationId };
}
