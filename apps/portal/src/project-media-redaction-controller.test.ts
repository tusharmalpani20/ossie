import { expect, test } from "bun:test";
import { ApiError, type api } from "./api";
import { ProjectMediaRedactionController } from "./project-media-redaction-controller";

test("Library redaction checks one exact attempt and unlocks if that copy was removed", async () => {
  const calls: { path: string; body?: unknown }[] = [];
  const request: typeof api = async <T>(path: string, body?: unknown): Promise<T> => {
    calls.push({ path, body });
    if (body) throw new ApiError("Lost response");
    if (calls.length === 2) return { operationId: path.split("/").at(-1), asset: {
      id: "01M3XCHYABZKBWQS08VDFWX74R", projectId: "different-project", sourceAssetId: "source", sourceType: "derivative",
    } } as T;
    throw new ApiError("The copy was removed", 410);
  };
  const controller = new ProjectMediaRedactionController("project", () => {}, request);
  const region = { x: .1, y: .2, width: .3, height: .4 };
  await controller.create("source", region);
  await controller.create("source", region);
  expect(controller.view.phase).toBe("unknown");
  await controller.check();
  expect(controller.view.phase).toBe("unknown");
  await controller.check();
  expect(controller.view.phase).toBe("removed");
  expect(controller.blocked).toBe(false);
  expect(calls).toEqual([{ path: calls[0]!.path, body: { region } }, { path: calls[0]!.path }, { path: calls[0]!.path }]);
});

test("An acknowledged copy can be reviewed after a lost response without repeating the write", async () => {
  const asset = {
    id: "01M3XCHYABZKBWQS08VDFWX74R", projectId: "project", sourceAssetId: "source", sourceType: "derivative",
    width: 800, height: 600, mimeType: "image/png", filename: "redacted-image.png", title: "Example", altText: "",
    byteSize: 100, revision: 1, usageCount: 0, createdAt: "", creator: { id: "author", name: "Alex" },
  };
  let writes = 0;
  const request: typeof api = async <T>(path: string, body?: unknown): Promise<T> => {
    if (body) { writes++; throw new ApiError("Lost response"); }
    return { operationId: path.split("/").at(-1), asset } as T;
  };
  const controller = new ProjectMediaRedactionController("project", () => {}, request);
  await controller.create("source", { x: .1, y: .2, width: .3, height: .4 });
  expect(controller.blocked).toBe(true);
  await controller.check();
  expect(controller.view).toEqual({ phase: "saved", asset });
  expect(writes).toBe(1);
});
