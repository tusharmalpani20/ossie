import { expect, test } from "bun:test";
import * as Y from "yjs";
import * as shared from "./index";
function read(doc: Y.Doc) { const draft = shared.decodeDraft(Y.encodeStateAsUpdate(doc)); if (draft.kind !== "document")
    throw new Error("Expected Document"); return draft; }
function fixture() { const doc = new Y.Doc(); Y.applyUpdate(doc, shared.buildBlankDraft("document", "Guide", "").state); return { doc, first: read(doc).sections[0]!.id }; }
test("Section creation hide/restore preserves map, title, blockOrder and move identity", () => {
    const { doc, first } = fixture(), id = shared.createId(), peer = new Y.Doc();
    try {
        const placement = { previousSectionId: first, nextSectionId: null };
        expect(shared.createDocumentSection(doc, id, "Notes", placement, {})).toEqual({ placement, title: "Notes" });
        const sections = doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>, section = sections.get(id)!, title = section.get("title"), order = section.get("blockOrder");
        Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
        shared.removeDocumentSection(doc, id, placement, {});
        expect(read(doc).sections.map(s => s.id)).toEqual([first]);
        expect(shared.documentSectionRecords(doc).find(s => s.id === id)).toEqual({ id, managed: true, deleted: true, title: "Notes" });
        shared.restoreDocumentSection(doc, id, placement, {});
        expect(sections.get(id)).toBe(section);
        expect(section.get("title")).toBe(title);
        expect(section.get("blockOrder")).toBe(order);
        shared.moveDocumentSection(doc, { sectionId: id, source: placement, destination: { previousSectionId: null, nextSectionId: first } }, {});
        expect(section.get("title")).toBe(title);
        Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
        expect(read(peer)).toEqual(read(doc));
    }
    finally {
        doc.destroy();
        peer.destroy();
    }
});
test("occupied, stale, last-Section and malformed lifecycle proposals reject before mutating", () => {
    const { doc, first } = fixture(), id = shared.createId(), gap = { previousSectionId: first, nextSectionId: null };
    try {
        const initial = Y.encodeStateAsUpdate(doc);
        for (const title of ["", " ", "x".repeat(256), "bad\0title"])
            expect(() => shared.createDocumentSection(doc, id, title, gap, {})).toThrow();
        expect(() => shared.createDocumentSection(doc, id, "Notes", { previousSectionId: null, nextSectionId: null }, {})).toThrow(shared.DocumentMoveConflict);
        expect(Y.encodeStateAsUpdate(doc)).toEqual(initial);
        shared.createDocumentSection(doc, id, "Notes", gap, {});
        const active = Y.encodeStateAsUpdate(doc);
        expect(() => shared.removeDocumentSection(doc, id, { previousSectionId: null, nextSectionId: first }, {})).toThrow(shared.DocumentMoveConflict);
        shared.insertDocumentText(doc, { sectionId: id, beforeBlockId: null }, {});
        const occupied = Y.encodeStateAsUpdate(doc);
        expect(() => shared.removeDocumentSection(doc, id, gap, {})).toThrow();
        expect(Y.encodeStateAsUpdate(doc)).toEqual(occupied);
        const legacy = fixture();
        try {
            const section = (legacy.doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(legacy.first)!;
            section.set("deleted", false);
            const bytes = Y.encodeStateAsUpdate(legacy.doc);
            expect(() => shared.removeDocumentSection(legacy.doc, legacy.first, { previousSectionId: null, nextSectionId: null }, {})).toThrow();
            expect(Y.encodeStateAsUpdate(legacy.doc)).toEqual(bytes);
        }
        finally {
            legacy.doc.destroy();
        }
        expect(active.byteLength).toBeGreaterThan(initial.byteLength);
    }
    finally {
        doc.destroy();
    }
});
test("inactive Section state must be empty, titled, uniquely identified and correctly flagged", () => {
    for (const mutate of [
        (section: Y.Map<unknown>) => section.set("deleted", "true"),
        (section: Y.Map<unknown>) => { const title = section.get("title") as Y.Text; title.delete(0, title.length); },
        (section: Y.Map<unknown>) => section.set("extra", true),
        (section: Y.Map<unknown>, doc: Y.Doc) => { const textId = shared.insertDocumentText(doc, { sectionId: read(doc).sections[0]!.id, beforeBlockId: null }, {}); (section.get("blockOrder") as Y.Array<string>).push([textId]); },
    ]) {
        const { doc, first } = fixture(), id = shared.createId(), gap = { previousSectionId: first, nextSectionId: null };
        try {
            shared.createDocumentSection(doc, id, "Notes", gap, {});
            shared.removeDocumentSection(doc, id, gap, {});
            const section = (doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(id)!;
            mutate(section, doc);
            expect(() => read(doc)).toThrow(shared.DraftValidationError);
        }
        finally {
            doc.destroy();
        }
    }
    const { doc, first } = fixture();
    try {
        const blockId = shared.insertDocumentText(doc, { sectionId: first, beforeBlockId: null }, {});
        expect(() => shared.createDocumentSection(doc, blockId, "Collision", { previousSectionId: first, nextSectionId: null }, {})).toThrow();
        const records = shared.documentSectionRecords(doc);
        expect(records).toEqual([{ id: first, managed: false, deleted: false, title: "Workflow" }]);
    }
    finally {
        doc.destroy();
    }
});
test("hidden Sections count toward the existing record cap", () => {
    const { doc, first } = fixture();
    try {
        for (let i = 1; i < 200; i++) {
            const id = shared.createId(), gap = { previousSectionId: first, nextSectionId: null };
            shared.createDocumentSection(doc, id, `Retained ${i}`, gap, {});
            shared.removeDocumentSection(doc, id, gap, {});
        }
        expect(read(doc).sections).toHaveLength(1);
        expect(shared.documentSectionRecords(doc)).toHaveLength(200);
        const before = Y.encodeStateAsUpdate(doc);
        expect(() => shared.createDocumentSection(doc, shared.createId(), "Overflow", { previousSectionId: first, nextSectionId: null }, {})).toThrow();
        expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    }
    finally {
        doc.destroy();
    }
});
test("retained Section titles consume canonical bytes alongside visible bodies", () => {
    const { doc, first } = fixture();
    try {
        for (let i = 0; i < 11; i++) {
            const id = shared.insertDocumentText(doc, { sectionId: first, beforeBlockId: null }, {}), prose = new Y.XmlText();
            prose.insert(0, "x".repeat(90000));
            (shared.getDocumentBody(doc, id).get(0) as Y.XmlElement).insert(0, [prose]);
        }
        expect(read(doc).sections[0]!.blocks).toHaveLength(11);
        const sections = doc.getMap("draft").get("sections") as Y.Map<unknown>;
        for (let i = 1; i < 200; i++) {
            const id = shared.createId(), title = new Y.Text();
            title.insert(0, "t".repeat(255));
            sections.set(id, new Y.Map<unknown>([["id", id], ["title", title], ["blockOrder", new Y.Array()], ["deleted", true]]));
        }
        expect(() => read(doc)).toThrow(shared.DraftValidationError);
    }
    finally {
        doc.destroy();
    }
});
test("hidden Section IDs cannot collide with blocks and orphan/minimum-active states reject", () => {
    const { doc, first } = fixture();
    try {
        const blockId = shared.insertDocumentText(doc, { sectionId: first, beforeBlockId: null }, {}), sections = doc.getMap("draft").get("sections") as Y.Map<unknown>, title = new Y.Text();
        title.insert(0, "Collision");
        sections.set(blockId, new Y.Map<unknown>([["id", blockId], ["title", title], ["blockOrder", new Y.Array()], ["deleted", true]]));
        expect(() => read(doc)).toThrow(shared.DraftValidationError);
    }
    finally {
        doc.destroy();
    }
    for (const deleted of [true, false]) {
        const { doc, first } = fixture();
        try {
            const root = doc.getMap("draft"), section = (root.get("sections") as Y.Map<Y.Map<unknown>>).get(first)!;
            section.set("deleted", deleted);
            (root.get("sectionOrder") as Y.Array<string>).delete(0, 1);
            expect(() => read(doc)).toThrow(shared.DraftValidationError);
        }
        finally {
            doc.destroy();
        }
    }
});
