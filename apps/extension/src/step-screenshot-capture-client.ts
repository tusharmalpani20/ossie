import { validateStepScreenshotCaptureTarget, validateStepScreenshotCaptureOperation } from '@ossie/shared';
import type { StepScreenshotCaptureView } from './step-screenshot-capture-controller';
import type { ConnectionState } from './extension-types';
import { request } from './runtime-client';
import { normalizeInstanceOrigin } from './instance-origin';
export type StepScreenshotAction = 'state' | 'prepare' | 'take' | 'check' | 'retry' | 'clear' | 'discard' | 'return';
export type StepScreenshotClientView = { loading: boolean; error: string; capture: StepScreenshotCaptureView | null };
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const invalid = () => Error('The original screenshot could not be confirmed. Check its outcome before continuing.');
function usable(c: ConnectionState) {
  const id = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
  try { return !!c.instance?.capture && c.instance.protocolMajor === 1 && !!c.user && !!c.organization && !!c.project
    && [c.instance.id,c.user.id,c.organization.id,c.project.id].every(value => id.test(value))
    && c.project.organizationId === c.organization.id && normalizeInstanceOrigin(c.instance.origin).origin === c.instance.origin
    && Date.parse(c.sessionExpiresAt ?? '') > Date.now() && !c.pendingSignIn && !c.exchangeUnknown && !c.signoutUnknown; } catch { return false; }
}
/** The safe worker view contains identifiers for commands, never pixels or credentials. */
export function validateStepScreenshotCaptureView(raw: unknown, connection: ConnectionState): StepScreenshotCaptureView | null {
  if (!raw || typeof raw !== 'object' || Object.getPrototypeOf(raw) !== Object.prototype) return null;
  const keys = Reflect.ownKeys(raw);
  if (keys.some(key => typeof key !== 'string' || !Object.getOwnPropertyDescriptor(raw,key)?.enumerable
    || !Object.hasOwn(Object.getOwnPropertyDescriptor(raw,key)!, 'value'))) return null;
  const row = raw as Record<string,unknown>, phase = row.phase;
  if (phase === 'empty') return keys.length === 1 ? {phase} : null;
  if (!['prepared','attempted','pending','retry-ready','confirmed'].includes(phase as string)) return null;
  const allowed = phase === 'confirmed' ? ['phase','operationId','target','operation'] : ['phase','operationId','target'];
  if (keys.length !== allowed.length || keys.some(key => !allowed.includes(key as string)) || !uuid(row.operationId)) return null;
  const target = validateStepScreenshotCaptureTarget(row.target);
  if (!target || !usable(connection)) return null;
  const value: StepScreenshotCaptureView = {phase:phase as StepScreenshotCaptureView['phase'],operationId:row.operationId,target};
  if (phase === 'confirmed') {
    const operation = validateStepScreenshotCaptureOperation(row.operation,{instanceId:connection.instance!.id,origin:connection.instance!.origin,
      organizationId:connection.organization!.id,projectId:connection.project!.id,operationId:row.operationId,target});
    if (!operation) return null;
    value.operation = operation;
  }
  return value;
}
const actions: Record<StepScreenshotAction,string> = {state:'captureStepScreenshotState',prepare:'captureStepScreenshotPrepare',take:'captureStepScreenshotTake',
  check:'captureStepScreenshotCheck',retry:'captureStepScreenshotRetry',clear:'captureStepScreenshotClear',discard:'captureStepScreenshotDiscard',return:'captureStepScreenshotReturn'};
const schedule = (expire:()=>void) => { const timer=setTimeout(expire,35000); return ()=>clearTimeout(timer); };
/** Popup lifetime only. Worker authority and durable storage own actual acquisition/recovery. */
export class StepScreenshotCaptureClient {
  private state: StepScreenshotClientView = {loading:false,error:'',capture:null};
  private active = true;
  private denied = false;
  private cancel: (()=>void) | null = null;
  private connection: ConnectionState;
  constructor(connection:ConnectionState,private changed:()=>void,private transport:(action:string,args?:Record<string,unknown>)=>Promise<unknown>=request,
    private deadline:(expire:()=>void)=>()=>void=schedule,private authorityLost:()=>void=()=>{}) {this.connection=structuredClone(connection);}
  get scopeUnavailable():boolean {return this.denied;}
  get available():boolean {return this.active && usable(this.connection);}
  get view():StepScreenshotClientView { return this.active && usable(this.connection) ? structuredClone(this.state) : {loading:false,error:'',capture:null}; }
  async run(action:StepScreenshotAction):Promise<void> {
    if (!this.active || !usable(this.connection) || this.state.loading) return;
    const prior=this.state.capture, id=prior?.operationId;
    if (!['state','prepare'].includes(action) && !id) return;
    if (action==='take' && prior?.phase!=='prepared' || action==='retry' && prior?.phase!=='retry-ready'
      || action==='return' && prior?.phase!=='confirmed') return;
    this.state={...this.state,loading:true,error:''};this.changed();
    let stop=()=>{};
    const interrupted=new Promise<never>((_,reject)=>{this.cancel=()=>reject(invalid());stop=this.deadline(this.cancel);});
    const read=async(name:StepScreenshotAction)=>{
      if (!this.active || !usable(this.connection)) throw invalid();
      const raw=await Promise.race([this.transport(actions[name],['state','prepare'].includes(name)?{}:{operationId:id}),interrupted]);
      if (!this.active || !usable(this.connection)) throw invalid();
      const checked=validateStepScreenshotCaptureView(raw,this.connection);
      if (!checked || !['state','prepare','clear','discard'].includes(name) && (checked.operationId!==id || JSON.stringify(checked.target)!==JSON.stringify(prior?.target))) throw invalid();
      // A reopened view is not this popup's explicit absence check.
      if (name==='state' && checked.phase==='retry-ready') checked.phase='pending';
      return checked;
    };
    // Popup and panel can both refresh during a Project change. The worker
    // retires in-flight reads (408) and serializes screenshot commands (409).
    // Keep the original deadline and never replay a user command.
    const runOnceOrRefresh = async () => {
      if (action !== 'state') return read(action);
      for (const delay of [75, 225]) {
        try { return await read('state'); }
        catch (failure) {
          const status = (failure as { status?: number })?.status;
          if (status !== 408 && status !== 409) throw failure;
          await Promise.race([new Promise(resolve => setTimeout(resolve, delay)), interrupted]);
        }
      }
      return read('state');
    };
    try {this.state={loading:false,error:'',capture:await runOnceOrRefresh()};this.denied=false;}
    catch (failure) {
      if (!this.active || !usable(this.connection)) return;
      let capture=prior ? structuredClone(prior) : null;
      if (capture?.phase==='retry-ready') capture.phase='pending';
      // A safe state read reveals a lost pending-write acknowledgement; it never takes or retries pixels.
      if (action==='take' || action==='retry') {try {capture=await read('state');} catch {capture=null;}}
      const status=(failure as {status?:number})?.status;
      if ([401,403,404].includes(status ?? 0)) {this.denied=true;capture=null;this.authorityLost();}
      if (action==='state' && capture?.phase==='empty') capture=null;
      const error=action==='state' && !capture
        ? 'Couldn’t check screenshot status. Try again before starting a capture.'
        : action==='prepare' && !capture?.operationId
        ? 'In the Document editor, choose Capture on an empty Step and keep that dialog open. Then try again from the editor tab.'
        : invalid().message;
      this.state={loading:false,error,capture};
    } finally {stop();this.cancel=null;if(this.active && usable(this.connection))this.changed();}
  }
  dispose(){this.active=false;this.cancel?.();this.cancel=null;this.state={loading:false,error:'',capture:null};}
}
