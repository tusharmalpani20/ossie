import { expect, test } from "bun:test";
import {
  createId,
  type DocumentDraft,
  type DocumentPublicationOperation,
  type DocumentPublicationReview,
} from "@ossie/shared";
import { ApiError } from "./api";
import { DocumentPublicationController } from "./document-publication-controller";

async function fixture(icon: string | null = null) {
  const contentId = createId(),
    projectId = createId();
  const draft: DocumentDraft = {
    schemaVersion: 1,
    kind: "document",
    title: "Setup",
    summary: "",
    locale: "en",
    cover: null,
    icon,
    tags: [],
    sections: [
      {
        id: createId(),
        title: "Instructions",
        blocks: [
          { id: createId(), type: "header", title: "Install the client" },
        ],
      },
    ],
  };
  const draftDigest = [
    ...new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify(draft)),
      ),
    ),
  ]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
  const source = { generation: 2, revision: 7, draftDigest };
  const review: DocumentPublicationReview = {
    content: {
      id: contentId,
      projectId,
      kind: "document",
      title: "Setup",
      generation: 2,
      revision: 7,
    },
    draft,
    source,
    readiness: {
      ready: true,
      issues: [],
      counts: {
        sectionCount: 1,
        blockCount: 1,
        stepCount: 0,
        mediaCount: 0,
        substantiveBlockCount: 1,
      },
      assetIds: [],
    },
    canPublish: true,
    latestPublication: null,
    publications: [],
    changedSincePublication: null,
  };
  const actorId = createId();
  function receipt(operationId: string): DocumentPublicationOperation {
    return {
      operationId,
      publication: {
        id: createId(),
        contentId,
        projectId,
        kind: "document",
        title: draft.title,
        summary: draft.summary,
        publishedAt: "2026-10-04T10:00:00.000Z",
        publishedBy: { id: actorId, name: "Owner" },
        source: { ...source },
        sectionCount: 1,
        blockCount: 1,
        stepCount: 0,
        mediaCount: 0,
      },
    };
  }
  let online = true,
    publishAllowed = true,
    readable = true,
    current: typeof source | null = { ...source };
  const context = {
    source: () => current,
    online: () => online,
    canPublish: () => publishAllowed,
    canRead: () => readable,
  };
  const calls: { path: string; body: unknown }[] = [];
  let handler: (path: string, body?: unknown) => Promise<unknown> = async () =>
    structuredClone(review);
  let onChange = () => {};
  const controller = new DocumentPublicationController(
    contentId,
    projectId,
    context,
    () => onChange(),
    async <T>(path: string, body?: unknown) => {
      calls.push({ path, body });
      return (await handler(path, body)) as T;
    },
  );
  return {
    controller,
    review,
    receipt,
    calls,
    contentId,
    setChanged: (next: () => void) => {
      onChange = next;
    },
    setHandler: (next: typeof handler) => {
      handler = next;
    },
    offline: () => {
      online = false;
    },
    demote: () => {
      publishAllowed = false;
    },
    deny: () => {
      readable = false;
    },
    peerEdit: () => {
      current = { ...source, revision: 8 };
    },
    unsaved: () => {
      current = null;
    },
  };
}

test("publishes exactly three frozen saved fences and confirms scoped immutable metadata", async () => {
  const f = await fixture();
  const reviewed = await f.controller.review();
  expect(reviewed).toEqual(f.review);
  f.setHandler(async (path) => ({
    operation: f.receipt(path.split("/").at(-1)!),
  }));
  const result = await f.controller.publish();
  expect(result?.publication.source).toEqual(f.review.source);
  expect(f.calls[1]!.body).toEqual(f.review.source);
  expect(Object.keys(f.calls[1]!.body as object)).toEqual([
    "generation",
    "revision",
    "draftDigest",
  ]);
  expect(f.controller.view.phase).toBe("confirmed");
});

test("the actual POST operation envelope confirms the publication", async () => {
  const f = await fixture();
  await f.controller.review();
  f.setHandler(async (path) => ({
    operation: f.receipt(path.split("/").at(-1)!),
  }));
  expect((await f.controller.publish())?.publication.contentId).toBe(
    f.contentId,
  );
  expect(f.controller.view.phase).toBe("confirmed");
});

test("malformed POST and GET envelopes stay unknown until an exact GET confirms the frozen receipt", async () => {
  for (const shape of ["bare", "null", "extra", "missing"] as const) {
    const f = await fixture();
    await f.controller.review();
    let expected!: DocumentPublicationOperation;
    function malformed() {
      if (shape === "bare") return expected;
      if (shape === "null") return { operation: null, extra: true };
      if (shape === "extra") return { operation: expected, extra: true };
      return { receipt: expected };
    }
    f.setHandler(async (path) => {
      expected = f.receipt(path.split("/").at(-1)!);
      if (shape === "null") return { operation: null };
      return malformed();
    });
    expect(await f.controller.publish()).toBeNull();
    expect(f.controller.view.phase).toBe("unknown");
    expect(f.controller.view.operation).toBeNull();
    f.setHandler(async () => malformed());
    expect(await f.controller.check()).toBeNull();
    expect(f.controller.view.phase).toBe("unknown");
    expect(await f.controller.publish()).toBeNull();
    f.setHandler(async () => ({ operation: expected }));
    expect(await f.controller.check()).toEqual(expected);
    expect(f.calls[2]).toEqual({ path: f.calls[1]!.path, body: undefined });
    expect(f.calls[3]).toEqual({ path: f.calls[1]!.path, body: undefined });
    expect(f.controller.view.phase).toBe("confirmed");
  }
});

test("peer edits, unsaved work and offline state prevent submission until explicit fresh review", async () => {
  for (const action of ["peerEdit", "unsaved", "offline"] as const) {
    const f = await fixture();
    await f.controller.review();
    f[action]();
    f.controller.sourceChanged();
    expect(await f.controller.publish()).toBeNull();
    expect(f.calls).toHaveLength(1);
    expect(f.controller.view.stale).toBe(true);
  }
});

test("a peer change during review rejects the late review", async () => {
  const f = await fixture();
  let resolve!: (value: unknown) => void;
  f.setHandler(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const pending = f.controller.review();
  f.peerEdit();
  resolve(f.review);
  expect(await pending).toBeNull();
  expect(f.controller.view.stale).toBe(true);
  expect(f.controller.view.review).toBeNull();
});

test("unknown recovery reads the same UUID once without another POST even after peer edits", async () => {
  const f = await fixture();
  await f.controller.review();
  f.setHandler(async () => {
    throw new ApiError("Connection ended");
  });
  expect(await f.controller.publish()).toBeNull();
  const path = f.calls[1]!.path;
  expect(f.controller.view.phase).toBe("unknown");
  expect(await f.controller.publish()).toBeNull();
  f.peerEdit();
  f.setHandler(async () => ({ operation: f.receipt(path.split("/").at(-1)!) }));
  expect((await f.controller.check())?.operationId).toBe(
    path.split("/").at(-1)!,
  );
  expect(f.calls).toHaveLength(3);
  expect(f.calls[2]).toEqual({ path, body: undefined });
  expect(f.controller.view.phase).toBe("confirmed");
});

test("authoritative absence permits only a fresh explicit review with a new UUID", async () => {
  const f = await fixture();
  await f.controller.review();
  f.setHandler(async () => {
    throw new ApiError("Connection ended");
  });
  await f.controller.publish();
  const firstPath = f.calls[1]!.path;
  f.setHandler(async () => ({ operation: null }));
  expect(await f.controller.check()).toBeNull();
  expect(await f.controller.publish()).toBeNull();
  expect(f.calls).toHaveLength(3);
  f.setHandler(async () => structuredClone(f.review));
  await f.controller.review();
  f.setHandler(async (path) => ({
    operation: f.receipt(path.split("/").at(-1)!),
  }));
  await f.controller.publish();
  expect(f.calls[4]!.path).not.toBe(firstPath);
});

test("forged successful receipts remain unknown and never disclose a confirmed copy", async () => {
  for (const mutation of [
    "uuid",
    "content",
    "project",
    "source",
    "title",
    "count",
    "extra",
  ] as const) {
    const f = await fixture();
    await f.controller.review();
    f.setHandler(async (path) => {
      const receipt = f.receipt(path.split("/").at(-1)!);
      if (mutation === "uuid") receipt.operationId = crypto.randomUUID();
      if (mutation === "content") receipt.publication.contentId = createId();
      if (mutation === "project") receipt.publication.projectId = createId();
      if (mutation === "source") receipt.publication.source.revision++;
      if (mutation === "title") receipt.publication.title = "Wrong source";
      if (mutation === "count") receipt.publication.blockCount++;
      if (mutation === "extra")
        Object.assign(receipt, { draft: f.review.draft });
      return { operation: receipt };
    });
    expect(await f.controller.publish()).toBeNull();
    expect(f.controller.view.phase).toBe("unknown");
    expect(f.controller.view.operation).toBeNull();
  }
});

test("lost Publish authority preserves authorized review and Check remains readable", async () => {
  const f = await fixture();
  await f.controller.review();
  f.setHandler(async () => {
    throw new ApiError("Connection ended");
  });
  await f.controller.publish();
  const path = f.calls[1]!.path;
  f.demote();
  f.setHandler(async () => ({ operation: f.receipt(path.split("/").at(-1)!) }));
  expect(await f.controller.check()).not.toBeNull();
  const g = await fixture();
  await g.controller.review();
  g.setHandler(async () => {
    throw new ApiError("Publish requires an Owner", 403);
  });
  expect(await g.controller.publish()).toBeNull();
  expect(g.controller.view.publishDenied).toBe(true);
  expect(g.controller.view.accessDenied).toBe(false);
  expect(g.controller.view.review?.draft).toEqual(g.review.draft);
});

test("401 and 404 clear all private review and pending receipt data", async () => {
  for (const status of [401, 404]) {
    const f = await fixture();
    await f.controller.review();
    f.setHandler(async () => {
      throw new ApiError("Unavailable", status);
    });
    await f.controller.publish();
    expect(f.controller.view.accessDenied).toBe(true);
    expect(f.controller.view.review).toBeNull();
    expect(f.controller.view.operation).toBeNull();
    expect(await f.controller.check()).toBeNull();
    expect(f.calls).toHaveLength(2);
  }
});

test("disposal ignores late review and publication responses", async () => {
  for (const stage of ["review", "publish"] as const) {
    const f = await fixture();
    if (stage === "publish") await f.controller.review();
    let resolve!: (value: unknown) => void;
    f.setHandler(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const pending =
      stage === "review" ? f.controller.review() : f.controller.publish();
    f.controller.destroy();
    resolve(
      stage === "review"
        ? f.review
        : { operation: f.receipt(f.calls.at(-1)!.path.split("/").at(-1)!) },
    );
    expect(await pending).toBeNull();
    expect(f.controller.view.review).toBeNull();
    expect(f.controller.view.operation).toBeNull();
  }
});

test("malformed or inconsistent review payloads never authorize POST", async () => {
  for (const mutation of [
    "content",
    "project",
    "kind",
    "digest",
    "count",
    "readiness",
  ] as const) {
    const f = await fixture();
    const bad = structuredClone(f.review);
    if (mutation === "content") bad.content.id = createId();
    if (mutation === "project") bad.content.projectId = createId();
    if (mutation === "kind") Object.assign(bad.content, { kind: "demo" });
    if (mutation === "digest") bad.draft.summary = "Changed canonical content";
    if (mutation === "count") bad.readiness.counts.blockCount++;
    if (mutation === "readiness") bad.readiness.ready = false;
    f.setHandler(async () => bad);
    expect(await f.controller.review()).toBeNull();
    expect(await f.controller.publish()).toBeNull();
    expect(f.calls).toHaveLength(1);
  }
});

test("server Publish denial blocks a locally authorized editor without removing readable review", async () => {
  const f = await fixture();
  f.review.canPublish = false;
  expect(await f.controller.review()).not.toBeNull();
  expect(await f.controller.publish()).toBeNull();
  expect(f.controller.view.publishDenied).toBe(true);
  expect(f.controller.view.review?.draft).toEqual(f.review.draft);
  expect(f.calls).toHaveLength(1);
});

test("review and returned view aliases cannot mutate the frozen source or expected receipt", async () => {
  const f = await fixture();
  const returned = await f.controller.review();
  const original = structuredClone(f.review);
  returned!.source.revision = 123;
  returned!.draft.title = "Mutated returned value";
  f.controller.view.review!.source.revision = 456;
  f.controller.view.review!.draft.title = "Mutated view";
  f.review.draft.title = "Mutated server object";
  f.setHandler(async (path) => {
    const receipt = f.receipt(path.split("/").at(-1)!);
    receipt.publication.title = original.draft.title;
    return { operation: receipt };
  });
  expect((await f.controller.publish())?.publication.title).toBe(
    original.draft.title,
  );
  expect(f.calls[1]!.body).toEqual(original.source);
});

test("disposal completes an outstanding request without waiting for the network", async () => {
  const f = await fixture();
  f.setHandler(() => new Promise(() => {}));
  const pending = f.controller.review();
  f.controller.destroy();
  const outcome = await Promise.race([
    pending.then(() => "cancelled"),
    new Promise((resolve) => setTimeout(() => resolve("still waiting"), 20)),
  ]);
  expect(outcome).toBe("cancelled");
});

test("source, connectivity and authority are checked immediately before POST", async () => {
  for (const action of ["offline", "demote", "deny", "peerEdit"] as const) {
    const f = await fixture();
    await f.controller.review();
    f.setChanged(() => {
      if (f.controller.view.phase === "pending") f[action]();
    });
    expect(await f.controller.publish()).toBeNull();
    expect(f.calls).toHaveLength(1);
  }
  const f = await fixture();
  await f.controller.review();
  f.setChanged(() => {
    if (f.controller.view.phase === "pending") f.controller.destroy();
  });
  expect(await f.controller.publish()).toBeNull();
  expect(f.calls).toHaveLength(1);
});

test("a failed Check cannot establish absence or permit another POST", async () => {
  for (const status of [400, 403, 409]) {
    const f = await fixture();
    await f.controller.review();
    f.setHandler(async () => {
      throw new ApiError("Connection ended");
    });
    await f.controller.publish();
    f.setHandler(async () => {
      throw new ApiError("Status unavailable", status);
    });
    await f.controller.check();
    expect(f.controller.view.phase).toBe("unknown");
    expect(await f.controller.review()).toBeNull();
    expect(await f.controller.publish()).toBeNull();
    expect(f.calls).toHaveLength(3);
  }
});

test("an initial interrupted review does not infer Publish denial from an unknown role", async () => {
  const controller = new DocumentPublicationController(
    createId(),
    createId(),
    {
      source: () => null,
      online: () => false,
      canPublish: () => false,
      canRead: () => true,
    },
    () => {},
  );
  controller.sourceChanged();
  expect(controller.view.publishDenied).toBe(false);
  expect(controller.view.accessDenied).toBe(false);
  expect(controller.view.stale).toBe(true);
  controller.destroy();
});


test("emoji icon review preserves exact literal, matching source digest and readiness", async () => {
  for (const icon of ["🐙", "👩🏽‍💻", "🇮🇳", "1️⃣"]) {
    const f = await fixture(icon);
    try {
      const reviewed = await f.controller.review();
      expect(reviewed?.draft.icon).toBe(icon);
      expect(reviewed?.source).toEqual(f.review.source);
      expect(reviewed?.readiness).toEqual(f.review.readiness);
      expect(f.controller.view.stale).toBe(false);
      expect(f.calls).toHaveLength(1);
    } finally { f.controller.destroy(); }
  }
});
test("malformed icon with an otherwise exact matching source digest never authorizes Publish", async () => {
  for (const icon of ["", "project", "🐙🐙", " 🐙 ", "❤", "\uD800"]) {
    const f = await fixture(icon);
    try {
      expect(await f.controller.review()).toBeNull();
      expect(f.controller.view.review).toBeNull();
      expect(f.controller.view.error).toBeTruthy();
      expect(await f.controller.publish()).toBeNull();
      expect(f.calls).toHaveLength(1);
    } finally { f.controller.destroy(); }
  }
});


test("review retains every scoped published version in newest-first order", async () => {
  const f = await fixture();
  const latest = f.receipt(crypto.randomUUID()).publication;
  const older = { ...f.receipt(crypto.randomUUID()).publication, publishedAt: "2026-10-03T10:00:00.000Z" };
  f.review.latestPublication = latest;
  f.review.publications = [latest, older];
  f.review.changedSincePublication = false;
  const result = await f.controller.review();
  expect(result?.publications).toEqual([latest, older]);
  expect(result?.publications).not.toBe(f.review.publications);
  result!.publications[1]!.title = "Changed returned version";
  expect(f.controller.view.review?.publications[1]!.title).toBe(older.title);
  f.controller.destroy();
});

test("missing, forged or inconsistent published version lists never authorize Publish", async () => {
  for (const mutation of ["missing", "not-array", "scope", "content", "duplicate", "order", "latest-mismatch", "missing-latest", "empty-list", "metadata"] as const) {
    const f = await fixture();
    const latest = f.receipt(crypto.randomUUID()).publication;
    const older = { ...f.receipt(crypto.randomUUID()).publication, publishedAt: "2026-10-03T10:00:00.000Z" };
    const bad = { ...structuredClone(f.review), latestPublication: latest, publications: [latest, older], changedSincePublication: false };
    if (mutation === "missing") delete (bad as Partial<typeof bad>).publications;
    if (mutation === "not-array") Object.assign(bad, { publications: {} });
    if (mutation === "scope") older.projectId = createId();
    if (mutation === "content") older.contentId = createId();
    if (mutation === "duplicate") bad.publications.push(older);
    if (mutation === "order") bad.publications.reverse();
    if (mutation === "latest-mismatch") bad.latestPublication = older;
    if (mutation === "missing-latest") Object.assign(bad, { latestPublication: null, changedSincePublication: null });
    if (mutation === "empty-list") bad.publications = [];
    if (mutation === "metadata") Object.assign(older, { extra: "private field" });
    f.setHandler(async () => bad);
    expect(await f.controller.review()).toBeNull();
    expect(f.controller.view.review).toBeNull();
    expect(await f.controller.publish()).toBeNull();
    expect(f.calls).toHaveLength(1);
    f.controller.destroy();
  }
});
