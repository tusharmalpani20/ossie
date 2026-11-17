import { expect, test } from "bun:test";
import { createId } from "@ossie/shared";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { createCollaboration } from "../collaboration";
import { createHttpFixture } from "../http-test-fixture";

test("MCP room admission uses the owner lease and bounds cold turns without a WebSocket", async () => {
  const environment = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== environment.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_mcp_cold_room" });
  let collaboration: Awaited<ReturnType<typeof createCollaboration>> | undefined;
  const occupied = Promise.withResolvers<void>();
  const hold = Promise.withResolvers<void>();
  try {
    await fixture.setup();
    collaboration = await createCollaboration(fixture.db, fixture.origin);
    const contentId = createId();
    const signal = AbortSignal.timeout(10_000);
    const turns: number[] = [];
    const first = collaboration.mutateMcpSavedDraft(contentId, 1, signal, async (revision, assertOwner) => {
      expect(revision).toBeNull();
      occupied.resolve();
      await hold.promise;
      await assertOwner();
      turns.push(0);
      return { content: { revision: 1 }, update: null };
    });
    await Promise.race([occupied.promise, first]);
    const queued = Array.from({ length: 7 }, (_, index) =>
      collaboration!.mutateMcpSavedDraft(contentId, 1, signal, async (revision, assertOwner) => {
        await assertOwner();
        expect(revision).toBeNull();
        turns.push(index + 1);
        return { content: { revision: 1 }, update: null };
      }));
    const noEffect = async () => { throw new Error("A rejected admission reached the command."); };
    await expect(collaboration.mutateMcpSavedDraft(contentId, 1, signal, noEffect)).rejects.toMatchObject({ status: 503 });
    await expect(collaboration.mutateMcpSavedDraft(createId(), 1, AbortSignal.abort(), noEffect)).rejects.toThrow();
    await expect(collaboration.mutateMcpSavedDraft(createId(), 1, signal, async (revision, assertOwner) => {
      expect(revision).toBeNull();
      await assertOwner();
      return { content: { revision: 1 }, update: null };
    })).resolves.toEqual({ content: { revision: 1 } });
    expect(turns).toEqual([]);
    hold.resolve();
    await Promise.all([first, ...queued]);
    expect(turns).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  } finally {
    hold.resolve();
    await collaboration?.close();
    await fixture.teardown();
  }
}, 30_000);
