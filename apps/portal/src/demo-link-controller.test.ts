import { expect, test } from "bun:test";
import {
  createId,
  type DemoLink,
  type DemoLinkCreateProposal,
  type DemoLinkRevokeProposal,
  type DemoLinkOperation,
} from "@ossie/shared";
import { ApiError } from "./api";
import { DemoLinkController } from "./demo-link-controller";

function fixture() {
  const contentId = createId(),
    projectId = createId();
  const create: DemoLinkCreateProposal = {
    publicationId: createId(),
    name: "  Training Link  ",
    slug: "training-link",
    expiresAt: "2025-03-01T10:00:00.000Z",
  };
  const existing: DemoLink = {
    id: createId(),
    contentId,
    projectId,
    publicationId: create.publicationId,
    kind: "demo",
    name: create.name,
    slug: create.slug,
    path: {
      organizationSlug: "ossie-team",
      projectSlug: "client-training",
      linkSlug: create.slug,
    },
    createdAt: "2025-01-01T10:00:00.000Z",
    createdBy: { id: createId(), name: "Owner" },
    expiresAt: create.expiresAt,
    revokedAt: null,
    revision: 1,
  };
  const revoke: DemoLinkRevokeProposal = {
    linkId: existing.id,
    revision: 1,
  };
  const calls: { path: string; body: unknown }[] = [];
  let manage = true,
    read = true,
    online = true,
    onChange = () => {};
  let handler: (path: string, body?: unknown) => Promise<unknown> = async (
    path,
  ) => ({ operation: receipt(path) });
  function receipt(path: string): DemoLinkOperation {
    const action = path.includes("link-revoke-operations")
      ? "revoke"
      : "create";
    return {
      operationId: path.split("/").at(-1)!,
      action,
      link: {
        ...existing,
        path: { ...existing.path },
        createdBy: { ...existing.createdBy },
        ...(action === "revoke"
          ? { revokedAt: "2025-01-02T10:00:00.000Z", revision: 2 }
          : {}),
      },
    };
  }
  const controller = new DemoLinkController(
    contentId,
    projectId,
    { canManage: () => manage, canRead: () => read, online: () => online },
    () => onChange(),
    async <T>(path: string, body?: unknown) => {
      calls.push({ path, body });
      return (await handler(path, body)) as T;
    },
  );
  return {
    controller,
    contentId,
    projectId,
    create,
    revoke,
    calls,
    receipt,
    existing,
    setHandler: (next: typeof handler) => {
      handler = next;
    },
    setChanged: (next: () => void) => {
      onChange = next;
    },
    demote: () => {
      manage = false;
    },
    promote: () => {
      manage = true;
    },
    deny: () => {
      read = false;
    },
    offline: () => {
      online = false;
    },
    reconnect: () => {
      online = true;
    },
  };
}

test("create and revoke use their exact routes and frozen wire proposals", async () => {
  for (const action of ["create", "revoke"] as const) {
    const f = fixture();
    const result =
      action === "create"
        ? await f.controller.create(f.create)
        : await f.controller.revoke(f.revoke);
    expect(result?.action).toBe(action);
    expect(f.calls[0]!.path).toStartWith(
      `/api/contents/${f.contentId}/${action === "create" ? "link-operations" : "link-revoke-operations"}/`,
    );
    expect(f.calls[0]!.body).toEqual(action === "create" ? f.create : f.revoke);
    expect(f.controller.view.phase).toBe("confirmed");
  }
});

test("pending blocks every second mutation and freezes independent proposal copies", async () => {
  const f = fixture();
  let resolve!: (value: unknown) => void;
  f.setHandler(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const original = structuredClone(f.create),
    pending = f.controller.create(f.create);
  f.create.name = "Mutated caller";
  expect(f.controller.view.proposal).toEqual({
    action: "create",
    value: original,
  });
  expect(await f.controller.revoke(f.revoke)).toBeNull();
  expect(await f.controller.create(f.create)).toBeNull();
  expect(f.calls).toHaveLength(1);
  const receipt = f.receipt(f.calls[0]!.path);
  expect(f.calls[0]!.body).toEqual(original);
  resolve({ operation: receipt });
  expect((await pending)?.link.name).toBe(original.name);
});

test("unknown outcomes recover only through exact GET after management loss", async () => {
  for (const action of ["create", "revoke"] as const) {
    const f = fixture();
    f.setHandler(async () => {
      throw new ApiError("Connection ended");
    });
    await (action === "create"
      ? f.controller.create(f.create)
      : f.controller.revoke(f.revoke));
    expect(f.controller.view.phase).toBe("unknown");
    f.demote();
    f.controller.contextChanged();
    expect(await f.controller.create(f.create)).toBeNull();
    expect(await f.controller.revoke(f.revoke)).toBeNull();
    f.setHandler(async (path) => ({ operation: f.receipt(path) }));
    expect((await f.controller.check())?.action).toBe(action);
    expect(f.calls).toHaveLength(2);
    expect(f.calls[1]).toEqual({ path: f.calls[0]!.path, body: undefined });
    expect(f.controller.view.managementDenied).toBe(true);
    expect(f.controller.view.accessDenied).toBe(false);
  }
});

test("only exact GET absence releases the frozen attempt for an explicit new UUID", async () => {
  const f = fixture();
  f.setHandler(async () => ({ operation: null }));
  await f.controller.create(f.create);
  expect(f.controller.view.phase).toBe("unknown");
  expect(await f.controller.create(f.create)).toBeNull();
  const path = f.calls[0]!.path;
  await f.controller.check();
  expect(f.controller.view.absent).toBe(true);
  expect(f.controller.view.proposal).toEqual({
    action: "create",
    value: f.create,
  });
  f.setHandler(async (path) => ({ operation: f.receipt(path) }));
  expect(await f.controller.create(f.create)).not.toBeNull();
  expect(f.calls[2]!.path).not.toBe(path);
});

test("wrong receipt scope, action, proposal or envelope remains unknown", async () => {
  for (const mutation of [
    "uuid",
    "content",
    "project",
    "publication",
    "name",
    "slug",
    "expiry",
    "action",
    "bare",
    "extra",
  ] as const) {
    const f = fixture();
    f.setHandler(async (path) => {
      const receipt = f.receipt(path);
      if (mutation === "uuid") receipt.operationId = crypto.randomUUID();
      if (mutation === "content") receipt.link.contentId = createId();
      if (mutation === "project") receipt.link.projectId = createId();
      if (mutation === "publication") receipt.link.publicationId = createId();
      if (mutation === "name") receipt.link.name = "Another proposal";
      if (mutation === "slug") {
        receipt.link.slug = "another-link";
        receipt.link.path.linkSlug = "another-link";
      }
      if (mutation === "expiry") receipt.link.expiresAt = null;
      if (mutation === "action") {
        receipt.action = "revoke";
        receipt.link.revokedAt = receipt.link.createdAt;
        receipt.link.revision = 2;
      }
      if (mutation === "bare") return receipt;
      if (mutation === "extra") return { operation: receipt, canManage: true };
      return { operation: receipt };
    });
    expect(await f.controller.create(f.create)).toBeNull();
    expect(f.controller.view.phase).toBe("unknown");
    expect(f.controller.view.operation).toBeNull();
  }
  for (const mutation of ["id", "revision"] as const) {
    const f = fixture();
    f.setHandler(async (path) => {
      const receipt = f.receipt(path);
      if (mutation === "id") receipt.link.id = createId();
      else receipt.link.revision++;
      return { operation: receipt };
    });
    expect(await f.controller.revoke(f.revoke)).toBeNull();
    expect(f.controller.view.phase).toBe("unknown");
  }
});

test("definite failures preserve the form, distinguish role loss and definitive tombstones", async () => {
  for (const status of [409, 422, 403, 410]) {
    const f = fixture();
    f.setHandler(async () => {
      throw new ApiError("Rejected", status);
    });
    await f.controller.create(f.create);
    expect(f.controller.view.phase).toBe("failed");
    expect(f.controller.view.proposal).toEqual({
      action: "create",
      value: f.create,
    });
    expect(f.controller.view.managementDenied).toBe(status === 403);
    expect(f.controller.view.tombstoned).toBe(status === 410);
    expect(f.controller.view.accessDenied).toBe(false);
    if (status === 403) {
      expect(await f.controller.create(f.create)).toBeNull();
      expect(f.calls).toHaveLength(1);
    }
  }
});

test("401/404 clear every private payload and reject further reads or writes", async () => {
  for (const status of [401, 404]) {
    const f = fixture();
    f.setHandler(async () => {
      throw new ApiError("Unavailable", status);
    });
    await f.controller.create(f.create);
    expect(f.controller.view.accessDenied).toBe(true);
    expect(f.controller.view.proposal).toBeNull();
    expect(f.controller.view.operation).toBeNull();
    expect(await f.controller.check()).toBeNull();
    expect(await f.controller.create(f.create)).toBeNull();
    expect(f.calls).toHaveLength(1);
  }
});

test("offline never submits and a failed Check cannot invent absence", async () => {
  const offline = fixture();
  offline.offline();
  expect(await offline.controller.create(offline.create)).toBeNull();
  expect(offline.calls).toEqual([]);
  for (const status of [400, 403, 409, 500]) {
    const f = fixture();
    f.setHandler(async () => {
      throw new ApiError("Server unavailable", 500);
    });
    await f.controller.create(f.create);
    f.setHandler(async () => {
      throw new ApiError("Status unavailable", status);
    });
    await f.controller.check();
    expect(f.controller.view.phase).toBe("unknown");
    expect(f.controller.view.absent).toBe(false);
    expect(await f.controller.revoke(f.revoke)).toBeNull();
    expect(f.calls).toHaveLength(2);
  }
});

test("disposal releases hanging requests and ignores late private data", async () => {
  const f = fixture();
  let resolve!: (value: unknown) => void;
  f.setHandler(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const pending = f.controller.create(f.create);
  f.controller.destroy();
  expect(await pending).toBeNull();
  resolve({ operation: f.receipt(f.calls[0]!.path) });
  await Promise.resolve();
  expect(f.controller.view.proposal).toBeNull();
  expect(f.controller.view.operation).toBeNull();
});

test("fresh authoritative permissions restore management even if local permission stayed true", async () => {
  const f = fixture();
  f.setHandler(async () => {
    throw new ApiError("Owner permission required", 403);
  });
  await f.controller.create(f.create);
  const first = f.calls[0]!.path;
  f.controller.contextChanged();
  expect(f.controller.view.managementDenied).toBe(true);
  f.setHandler(async (path) => ({ operation: f.receipt(path) }));
  expect(await f.controller.create(f.create)).toBeNull();
  f.controller.permissionsReviewed();
  expect(f.controller.view.managementDenied).toBe(false);
  expect(await f.controller.create(f.create)).not.toBeNull();
  expect(f.calls[1]!.path).not.toBe(first);
});

test("permission refresh cannot release unknown UUID or restore denied private access", async () => {
  const f = fixture();
  f.setHandler(async () => {
    throw new ApiError("Connection ended");
  });
  await f.controller.create(f.create);
  f.demote();
  f.controller.contextChanged();
  f.controller.permissionsReviewed();
  expect(f.controller.view.phase).toBe("unknown");
  expect(f.controller.view.managementDenied).toBe(true);
  f.promote();
  f.controller.permissionsReviewed();
  expect(f.controller.view.phase).toBe("unknown");
  expect(await f.controller.create(f.create)).toBeNull();
  f.setHandler(async (path) => ({ operation: f.receipt(path) }));
  expect(await f.controller.check()).not.toBeNull();
  expect(f.calls[1]).toEqual({ path: f.calls[0]!.path, body: undefined });
  const denied = fixture();
  denied.setHandler(async () => {
    throw new ApiError("Unavailable", 404);
  });
  await denied.controller.create(denied.create);
  denied.controller.permissionsReviewed();
  expect(denied.controller.view.accessDenied).toBe(true);
  expect(denied.controller.view.proposal).toBeNull();
});

test("immediate notifications cannot dispatch duplicate writes or bypass changed authority", async () => {
  const f = fixture();
  let attempted = false;
  f.setChanged(() => {
    if (!attempted) {
      attempted = true;
      void f.controller.revoke(f.revoke);
    }
  });
  await f.controller.create(f.create);
  expect(f.calls).toHaveLength(1);
  expect(f.calls[0]!.path).toContain("/link-operations/");
  for (const action of ["offline", "demote", "deny"] as const) {
    const changed = fixture();
    changed.setChanged(() => {
      if (changed.controller.view.phase === "pending") changed[action]();
    });
    expect(await changed.controller.create(changed.create)).toBeNull();
    expect(changed.calls).toHaveLength(0);
  }
});

test("caller and visible proposal mutations cannot change frozen create or revoke expectations", async () => {
  for (const action of ["create", "revoke"] as const) {
    const f = fixture();
    let resolve!: (value: unknown) => void;
    f.setHandler(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const pending =
      action === "create"
        ? f.controller.create(f.create)
        : f.controller.revoke(f.revoke);
    if (action === "create") f.create.name = "Changed caller";
    else f.revoke.revision = 99;
    const visible = f.controller.view.proposal!;
    if (visible.action === "create") visible.value.name = "Changed public view";
    else visible.value.revision = 100;
    resolve({ operation: f.receipt(f.calls[0]!.path) });
    expect((await pending)?.action).toBe(action);
    expect(f.controller.view.phase).toBe("confirmed");
  }
});

test("full access loss cancels pending recovery and immediately clears private payloads", async () => {
  const f = fixture();
  f.setHandler(async () => {
    throw new ApiError("Connection ended");
  });
  await f.controller.create(f.create);
  let resolve!: (value: unknown) => void;
  f.setHandler(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const checking = f.controller.check();
  f.deny();
  f.controller.contextChanged();
  expect(await checking).toBeNull();
  expect(f.controller.view.accessDenied).toBe(true);
  expect(f.controller.view.proposal).toBeNull();
  expect(f.controller.view.operation).toBeNull();
  resolve({ operation: f.receipt(f.calls[0]!.path) });
  await Promise.resolve();
  expect(f.controller.view.operation).toBeNull();
});

test("a Document receipt cannot confirm a Demo operation or its exact recovery", async () => {
  const f = fixture();
  f.setHandler(async path => ({operation:{...f.receipt(path),link:{...f.receipt(path).link,kind:"document"}}}));
  expect(await f.controller.create(f.create)).toBeNull();
  expect(f.controller.view.phase).toBe("unknown");
  expect(f.controller.view.operation).toBeNull();
  f.setHandler(async path => ({operation:f.receipt(path)}));
  expect((await f.controller.check())?.link.kind).toBe("demo");
  expect(f.calls[1]).toEqual({path:f.calls[0]!.path,body:undefined});
});

test("confirmed receipt copies are independent and Demo access loss uses its own label", async () => {
  const f = fixture();
  let raw!: DemoLinkOperation;
  f.setHandler(async path => ({operation:raw=f.receipt(path)}));
  const result = await f.controller.create(f.create);
  const original = structuredClone(f.controller.view.operation);
  raw.link.name = "Transport mutated";
  result!.link.createdBy.name = "Caller mutated";
  expect(f.controller.view.operation).toEqual(original);
  f.deny();
  f.controller.contextChanged();
  expect(f.controller.view.error).toBe("This Demo is unavailable.");
  expect(f.controller.view.operation).toBeNull();
  expect(f.controller.view.proposal).toBeNull();
});


test("only a confirmed duplicate Create response identifies its rejected slug", async () => {
  const message = "This public Link slug or URL has already been used.";
  const f = fixture();
  f.setHandler(async () => { throw new ApiError(message, 409, { slug: "Choose a new Link slug." }); });
  await f.controller.create(f.create);
  expect(f.controller.view.phase).toBe("failed");
  expect(f.controller.view.slugConflict).toBe(f.create.slug);
  expect(f.controller.view.proposal).toEqual({ action: "create", value: f.create });
  f.controller.dismissError();
  expect(f.controller.view.slugConflict).toBeNull();
  for (const [status, error, fields] of [
    [409, message, {}], [409, "The Publication changed.", { slug: "Review this value." }],
    [422, message, { slug: "Check syntax." }], [500, message, { slug: "Unknown result." }],
    [0, message, { slug: "No response." }],
  ] as const) {
    const other = fixture();
    other.setHandler(async () => { throw new ApiError(error, status, fields); });
    await other.controller.create(other.create);
    expect(other.controller.view.slugConflict).toBeNull();
    expect(other.controller.view.phase).toBe(status === 0 || status >= 500 ? "unknown" : "failed");
  }
  const revoke = fixture();
  revoke.setHandler(async () => { throw new ApiError(message, 409, { slug: "Choose a new Link slug." }); });
  await revoke.controller.revoke(revoke.revoke);
  expect(revoke.controller.view.slugConflict).toBeNull();
});
