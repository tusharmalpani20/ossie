/** Delay only real API results; never supply successful authorization or data. */
export type ProjectCreationDeliveryRecord = { path: string; method: string; body: any; status: number; data: any; delivered: number };
export class ProjectCreationDeliveryFixture {
  organization: string | null = null;
  records: ProjectCreationDeliveryRecord[] = [];
  private gate: { method: string; mode: 'hold' | 'lost'; expectedOperationId?: string; entered: boolean; release: () => void; wait: Promise<void> } | null = null;
  matches(request: Request) {
    const path = new URL(request.url).pathname;
    return this.organization !== null && (path === `/api/organizations/${this.organization}/projects` && request.method === 'POST'
      || path.startsWith(`/api/organizations/${this.organization}/project-operations/`) && request.method === 'GET');
  }
  control(method: 'POST' | 'GET', mode: 'hold' | 'lost', expectedOperationId?: string) {
    this.release(); let release!: () => void;
    const wait = new Promise<void>(resolve => { release = resolve; });
    const gate = { method, mode, expectedOperationId, entered: false, release, wait }; this.gate = gate; return gate;
  }
  release() { this.gate?.release(); this.gate = null; }
  async deliver(request: Request, response: Response, body: unknown) {
    if (!this.matches(request)) return response;
    const record: ProjectCreationDeliveryRecord = { path: new URL(request.url).pathname, method: request.method, body,
      status: response.status, data: await response.clone().json(), delivered: 0 };
    this.records.push(record);
    const gate = this.gate;
    if (gate?.method === request.method && (!gate.expectedOperationId || record.path === `/api/organizations/${this.organization}/project-operations/${gate.expectedOperationId}`)) {
      gate.entered = true;
      if (gate.mode === 'hold') await gate.wait;
      else {
        if (response.status !== 201) throw Error('Lost-result fixture requires a genuinely committed Project');
        record.delivered = 503; return Response.json({ error: 'Controlled committed response delivery failed.' }, { status: 503 });
      }
    }
    record.delivered = response.status; return response;
  }
}
