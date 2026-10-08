import { expect, test } from "bun:test";
import { api, ApiError } from "./api";
import { canonicalAttachmentState } from "@ossie/shared";
import type {
  DocumentAttachmentReview,
  DocumentAttachmentStatus,
  DocumentAttachmentProposal,
} from "@ossie/shared";
import { AttachmentSaveController } from "./attachment-save-controller";
const id = "01M3XCHYABZKBWQS08VDFWX74N",
  stepId = "01M3XCHYABZKBWQS08VDFWX74P",
  sourceId = "01M3XCHYABZKBWQS08VDFWX74Q",
  attachmentId = "01M3XCHYABZKBWQS08VDFWX74R";
const candidate = {
  altText: "Workflow with a Contents panel",
  decorative: false,
};
const review: DocumentAttachmentReview = {
  content: {
    id,
    projectId: id,
    kind: "document",
    title: "Workflow",
    revision: 1,
    generation: 1,
  },
  step: {
    id: stepId,
    title: "Step",
    assetId: null,
    annotations: [],
    altText: "Workflow",
    decorative: false,
  },
  attachment: {
    id: attachmentId,
    title: "Chosen workflow",
    width: 800,
    height: 600,
    mimeType: "image/png",
    altText: "Suggested workflow",
  },
  baselineDigest: "a".repeat(64),
};
async function receipt(
  operationId: string,
  generation = 1,
): Promise<DocumentAttachmentStatus> {
  const step = {
    id: stepId,
    type: "step" as const,
    title: "Step",
    assetId: attachmentId,
    sourceUrl: null,
    annotations: [],
    altText: candidate.altText,
    body: { type: "doc" as const, content: [] },
  };
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(
      canonicalAttachmentState({
        assetId: attachmentId,
        annotations: [],
        altText: candidate.altText,
        decorative: false,
      }),
    ),
  );
  const stateDigest = [...new Uint8Array(bytes)]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
  return {
    operation: {
      operationId,
      stepId,
      assetId: attachmentId,
      generation: 1,
      revision: 2,
      stateDigest,
      createdAt: "2026-10-02T00:00:00Z",
    },
    content: { ...review.content, generation, revision: 2 },
    draft: {
      kind: "document",
      schemaVersion: 1,
      title: "Workflow",
      summary: "",
      locale: "en",
      cover: null,
      icon: null,
      tags: [],
      sections: [{ id, title: "Workflow", blocks: [step] }],
    },
    stateBase64: "",
  };
}
test("a screenshot-less Step receives a verified Library attachment review without pretending it is a replacement", async () => {
  const request = (async () => review) as typeof api;
  const controller = new AttachmentSaveController(
    id, 1, stepId, () => { }, async () => "allowed", () => { }, request,
  );
  await controller.review(attachmentId);
  expect(controller.view.phase).toBe("ready");
  expect(controller.view.review?.step.assetId).toBeNull();
});
test("lost attachment response resolves its attachment receipt using exact GET with zero additional POSTs", async () => {
  const calls: { path: string; body?: DocumentAttachmentProposal }[] = [];
  let uuid = "",
    accepted = 0;
  const request = (async (path: string, body?: DocumentAttachmentProposal) => {
    calls.push({ path, body });
    if (path.includes("attachment-review")) return review;
    if (body) {
      uuid = path.split("/").at(-1)!;
      throw new ApiError("Lost acknowledgement");
    }
    return receipt(uuid);
  }) as typeof api;
  const controller = new AttachmentSaveController(
    id,
    1,
    stepId,
    () => { },
    async () => "allowed",
    () => {
      accepted++;
    },
    request,
  );
  await controller.review(attachmentId);
  await controller.save(candidate);
  expect(controller.blocked).toBe(true);
  await controller.check();
  expect(controller.view.phase).toBe("saved");
  expect(accepted).toBe(1);
  expect(calls.filter((call) => call.body)).toHaveLength(1);
  expect(calls.find((call) => call.body)?.body).toEqual({
    ...candidate,
    confirmation: true,
    generation: 1,
    stepId,
    assetId: null,
    baselineDigest: review.baselineDigest,
    attachmentAssetId: attachmentId,
  });
  expect(calls.at(-1)!.path).toContain(
    `/attachment-operations/${uuid}?generation=1&stepId=${stepId}&proposalDigest=`,
  );
});
test("confirmed absence requires fresh review and explicit confirmation; older generation receipt never merges into a new room", async () => {
  let posts = 0,
    uuid = "",
    absent = true,
    accepted = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.includes("attachment-review")) return review;
    if (body) {
      posts++;
      uuid = path.split("/").at(-1)!;
      throw new ApiError("Lost response");
    }
    return absent
      ? { ...(await receipt(uuid)), operation: null }
      : receipt(uuid, 2);
  }) as typeof api;
  const controller = new AttachmentSaveController(
    id,
    1,
    stepId,
    () => { },
    async () => "stale",
    () => {
      accepted++;
    },
    request,
  );
  await controller.review(attachmentId);
  await controller.save(candidate);
  await controller.check();
  expect(posts).toBe(1);
  expect(controller.view.phase).toBe("failed");
  expect(controller.blocked).toBe(false);
  await controller.save(candidate);
  expect(posts).toBe(1);
  await controller.review(attachmentId);
  await controller.save(candidate);
  absent = false;
  await controller.check();
  expect(posts).toBe(2);
  expect(controller.view.phase).toBe("saved");
  expect(accepted).toBe(0);
  expect(controller.view.outcome?.content.generation).toBe(2);
});

test("a malformed same-revision attachment state cannot be applied to the live room", async () => {
  let accepted = 0;
  const request = (async (path: string) => {
    if (path.includes("attachment-review")) return review;
    return {
      ...(await receipt(path.split("/").at(-1)!)),
      operation: {
        ...(await receipt(path.split("/").at(-1)!)).operation!,
        stateDigest: "b".repeat(64),
      },
    };
  }) as typeof api;
  const controller = new AttachmentSaveController(
    id,
    1,
    stepId,
    () => { },
    async () => "allowed",
    () => {
      accepted++;
    },
    request,
  );
  await controller.review(attachmentId);
  await controller.save(candidate);
  expect(accepted).toBe(0);
  expect(controller.view.phase).toBe("unknown");
});

test("known session denial during creation clears the review and invokes private cleanup before any retry", async () => {
  let cleared = 0,
    posts = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.includes("attachment-review")) return review;
    if (body) posts++;
    throw new ApiError("Session unavailable", 401);
  }) as typeof api;
  let controller: AttachmentSaveController;
  controller = new AttachmentSaveController(
    id,
    1,
    stepId,
    () => { },
    async () => {
      throw new Error("Authority follow-up must not be needed");
    },
    () => { },
    request,
    () => {
      expect(controller.view.review).toBeNull();
      expect(controller.blocked).toBe(false);
      cleared++;
    },
  );
  await controller.review(attachmentId);
  await controller.save(candidate);
  await controller.check();
  expect(cleared).toBe(1);
  expect(posts).toBe(1);
  expect(controller.view.outcome).toBeNull();
});
test("confirmed earlier attachment remains distinct from a newer current target", async () => {
  let uuid = "";
  const request = (async (path: string, body?: unknown) => {
    if (path.includes("attachment-review")) return review;
    if (body) {
      uuid = path.split("/").at(-1)!;
      throw new ApiError("Lost response");
    }
    const value = await receipt(uuid);
    value.content.revision = 3;
    const step = value.draft.sections[0]!.blocks[0]!;
    if (step.type !== "step") throw new Error("Step fixture");
    step.altText = "Later peer description";
    return value;
  }) as typeof api;
  const controller = new AttachmentSaveController(
    id,
    1,
    stepId,
    () => { },
    async () => "allowed",
    () => { },
    request,
  );
  await controller.review(attachmentId);
  await controller.save(candidate);
  await controller.check();
  expect(controller.view.phase).toBe("saved");
  expect(controller.view.currentMatches).toBe(false);
  expect(controller.view.outcome?.operation?.assetId).toBe(attachmentId);
});

test("an attachment same-revision receipt cannot invent Crop even with a self-consistent state digest", async () => {
  let accepted = 0;
  const request = (async (path: string) => {
    if (path.includes("attachment-review")) return review;
    const value = await receipt(path.split("/").at(-1)!);
    const step = value.draft.sections[0]!.blocks[0]!;
    if (step.type !== "step") throw new Error("Step fixture");
    step.crop = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
    const bytes = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(
        canonicalAttachmentState({
          assetId: step.assetId!,
          annotations: step.annotations,
          altText: step.altText,
          decorative: false,
          crop: step.crop,
        }),
      ),
    );
    value.operation!.stateDigest = [...new Uint8Array(bytes)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    return value;
  }) as typeof api;
  const controller = new AttachmentSaveController(
    id,
    1,
    stepId,
    () => { },
    async () => "allowed",
    () => {
      accepted++;
    },
    request,
  );
  await controller.review(attachmentId);
  await controller.save(candidate);
  expect(accepted).toBe(0);
  expect(controller.view.phase).toBe("unknown");
});

test("a receipt for another destination cannot confirm the reviewed attachment", async () => {
  let accepted = 0;
  const request = (async (path: string) => {
    if (path.includes("attachment-review")) return review;
    const value = await receipt(path.split("/").at(-1)!);
    value.operation!.assetId = sourceId;
    return value;
  }) as typeof api;
  const controller = new AttachmentSaveController(
    id,
    1,
    stepId,
    () => { },
    async () => "allowed",
    () => {
      accepted++;
    },
    request,
  );
  await controller.review(attachmentId);
  await controller.save(candidate);
  expect(accepted).toBe(0);
  expect(controller.view.phase).toBe("unknown");
});

test("a prior confirmed attachment stays resolved after a newer same-generation screenshot removal", async () => {
  let uuid = "",
    accepted = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.includes("attachment-review")) return review;
    if (body) {
      uuid = path.split("/").at(-1)!;
      throw new ApiError("Lost response");
    }
    const value = await receipt(uuid);
    value.content.revision = 3;
    const step = value.draft.sections[0]!.blocks[0]!;
    if (step.type !== "step") throw new Error("Step fixture");
    step.assetId = null;
    step.annotations = [];
    delete step.crop;
    delete step.decorative;
    return value;
  }) as typeof api;
  const controller = new AttachmentSaveController(
    id,
    1,
    stepId,
    () => { },
    async () => "allowed",
    () => {
      accepted++;
    },
    request,
  );
  await controller.review(attachmentId);
  await controller.save(candidate);
  await controller.check();
  expect(controller.view.phase).toBe("saved");
  expect(controller.view.currentMatches).toBe(false);
  expect(accepted).toBe(1);
  expect(controller.blocked).toBe(false);
  expect(controller.view.outcome?.operation?.assetId).toBe(attachmentId);
});

test("same-revision attachment rejects noncanonical decorative and Crop fields before applying state", async () => {
  for (const extra of [{ decorative: false }, { crop: null }]) {
    let accepted = 0;
    const request = (async (path: string) => {
      if (path.includes("attachment-review")) return review;
      const value = await receipt(path.split("/").at(-1)!);
      Object.assign(value.draft.sections[0]!.blocks[0]!, extra);
      return value;
    }) as typeof api;
    const controller = new AttachmentSaveController(
      id, 1, stepId, () => { }, async () => "allowed",
      () => { accepted++; },
      request,
    );
    await controller.review(attachmentId);
    await controller.save(candidate);
    expect(accepted).toBe(0);
    expect(controller.view.phase).toBe("unknown");
  }
});

test("eligible attachment history binds the original hidden alt and reviewed result independently of newer current state", async () => {
  for (const malformed of ["valid", "digest", "before", "after", "marks", "crop", "legacy-valid", "legacy-digest"] as const) {
    let accepted = 0;
    const request = (async (path: string) => {
      if (path.includes("attachment-review")) return review;
      const value = await receipt(path.split("/").at(-1)!); value.content.revision = 3;
      value.operation!.history = {
        before: { assetId: null, annotations: [], altText: review.step.altText, decorative: false },
        after: { assetId: attachmentId, annotations: [], altText: candidate.altText, decorative: false },
      };
      if (malformed === "legacy-valid" || malformed === "legacy-digest") value.operation!.history = null;
      if (malformed === "digest" || malformed === "legacy-digest") value.operation!.stateDigest = "0".repeat(64);
      if (malformed === "before") value.operation!.history!.before.altText = "Wrong previous hidden description";
      if (malformed === "after") value.operation!.history!.after.assetId = sourceId;
      if (malformed === "marks") value.operation!.history!.after.annotations = [{ id: sourceId, type: "box", x: .1, y: .1, width: .2, height: .2, label: "Unreviewed mark" }];
      if (malformed === "crop") value.operation!.history!.after.crop = { x: .1, y: .1, width: .2, height: .2 };
      const target = value.draft.sections[0]!.blocks[0]!; if (target.type !== "step") throw new Error();
      target.assetId = null; target.altText = "Later hidden peer description";
      return value;
    }) as typeof api;
    const controller = new AttachmentSaveController(id, 1, stepId, () => { }, async () => "allowed", () => { accepted++; }, request);
    await controller.review(attachmentId); await controller.save(candidate);
    expect(accepted).toBe(malformed === "valid" || malformed === "legacy-valid" ? 1 : 0);
    expect(controller.view.phase).toBe(malformed === "valid" || malformed === "legacy-valid" ? "saved" : "unknown");
    expect(controller.view.currentMatches).toBe(false);
  }
});

const captureId = '8465ef57-1081-4244-b68b-94e5982248ef';
test('capture attachment review requires exact server echo; ordinary Library rejects any unexpected capture reference', async () => {
  for (const returned of [undefined, 'a465ef57-1081-4244-b68b-94e5982248ef', captureId]) {
    let posts = 0;
    const request = (async (_path: string, body?: unknown) => {
      if (body) posts++;
      return { ...structuredClone(review), ...(returned !== undefined ? { captureOperationId: returned } : {}) };
    }) as typeof api;
    const controller = new AttachmentSaveController(id, 1, stepId, () => {}, async () => 'allowed', () => {}, request);
    await controller.review(attachmentId, captureId);
    expect(controller.view.phase).toBe(returned === captureId ? 'ready' : 'failed');
    if (returned !== captureId) { await controller.save(candidate); expect(posts).toBe(0); }
  }
  for (const returned of [captureId, undefined]) {
    const request = (async () => Object.assign(structuredClone(review), { captureOperationId: returned })) as typeof api;
    const controller = new AttachmentSaveController(id, 1, stepId, () => {}, async () => 'allowed', () => {}, request);
    await controller.review(attachmentId); expect(controller.view.phase).toBe('failed');
  }
});
test('capture review query and immutable Attach freeze server reference despite staged and response mutations', async () => {
  const calls: { path: string; body?: DocumentAttachmentProposal }[] = [];
  const serverReview = { ...structuredClone(review), captureOperationId: captureId };
  const request = (async (path: string, body?: DocumentAttachmentProposal) => {
    calls.push({ path, body });
    if (!body) return serverReview;
    return receipt(path.split('/').at(-1)!);
  }) as typeof api;
  const controller = new AttachmentSaveController(id, 1, stepId, () => {}, async () => 'allowed', () => {}, request);
  await controller.review(attachmentId, captureId);
  serverReview.captureOperationId = 'a465ef57-1081-4244-b68b-94e5982248ef';
  await controller.save({ ...candidate, captureOperationId: serverReview.captureOperationId } as typeof candidate);
  expect(calls[0]!.path).toContain('&captureOperationId=' + encodeURIComponent(captureId));
  expect(calls[1]!.body?.captureOperationId).toBe(captureId); expect(controller.view.phase).toBe('saved');
});
test('ordinary Library candidate cannot introduce a capture reference and unknown capture saves check exact digest without retry', async () => {
  for (const captured of [false, true]) {
    const calls: { path: string; body?: DocumentAttachmentProposal }[] = [];
    let operationId = '';
    const request = (async (path: string, body?: DocumentAttachmentProposal) => {
      calls.push({ path, body });
      if (path.includes('attachment-review')) return { ...structuredClone(review), ...(captured ? { captureOperationId: captureId } : {}) };
      if (body) { operationId = path.split('/').at(-1)!; throw new ApiError('Lost response'); }
      return receipt(operationId);
    }) as typeof api;
    const controller = new AttachmentSaveController(id, 1, stepId, () => {}, async () => 'allowed', () => {}, request);
    await controller.review(attachmentId, captured ? captureId : undefined);
    await controller.save({ ...candidate, captureOperationId: captureId } as typeof candidate);
    expect(controller.view.phase).toBe('unknown');
    await controller.check(); expect(controller.view.phase).toBe('saved');
    const proposal = calls.find(call => call.body)!.body!;
    expect(Object.hasOwn(proposal, 'captureOperationId')).toBe(captured);
    const { canonicalAttachmentProposal } = await import('@ossie/shared');
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalAttachmentProposal({ contentId: id, ...proposal })));
    const digest = [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    expect(calls.at(-1)!.path).toContain('proposalDigest=' + digest);
    expect(calls.filter(call => call.body)).toHaveLength(1);
  }
});
