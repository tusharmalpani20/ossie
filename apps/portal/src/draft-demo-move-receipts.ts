/** Bounded receipt/source bookkeeping, separate for each Demo ordering family. */
export class DraftDemoMoveReceipts {
    private revision = 0;
    private readonly sources = new Set<string>();
    private readonly latest = new Map<string, string>();
    seen(operationId: string, revision: number) {
        return this.sources.has(operationId) || revision <= this.revision;
    }
    record(operationId: string, revision: number, targetId: string) {
        this.sources.add(operationId);
        this.revision = revision;
        this.advance(targetId, operationId);
    }
    current(targetId: string, fallback: string) {
        return this.latest.get(targetId) ?? fallback;
    }
    advance(targetId: string, operationId: string) {
        this.latest.set(targetId, operationId);
    }
    prune(retained: readonly {
        sourceOperationId: string;
        targetId: string;
    }[]) {
        const sources = new Set(retained.map((entry) => entry.sourceOperationId));
        const targets = new Set(retained.map((entry) => entry.targetId));
        for (const id of this.sources)
            if (!sources.has(id))
                this.sources.delete(id);
        for (const id of this.latest.keys())
            if (!targets.has(id))
                this.latest.delete(id);
    }
    clear() {
        this.sources.clear();
        this.latest.clear();
    }
}
