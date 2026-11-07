import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import catalog from "./catalog.generated.json";
import { brandStates, brandThemes, brandPalettes, getBrandAsset, getBrandSvg } from "./index";
import { recolorBrandSvg } from "./recolor";

// Recolouring must never change expressions, silhouette or reference geometry.
const geometry = (svg: string) => Array.from(svg.matchAll(/\b(?:d|viewBox|transform|clip-path|mask)="[^"]*"/g), match => match[0]);

describe("shared Ossie brand assets", () => {
  test("all supplied production SVGs retain geometry and valid local references in all themes", async () => {
    expect(Object.keys(catalog)).toHaveLength(23);
    for (const theme of brandThemes) {
      for (const [path, original] of Object.entries(catalog)) {
        const generated = await readFile(join(import.meta.dir, "../generated", theme, path), "utf8");
        expect(geometry(generated)).toEqual(geometry(original));
        const ids = Array.from(generated.matchAll(/\bid="([^"]+)"/g), match => match[1]);
        expect(new Set(ids).size).toBe(ids.length);
        for (const reference of generated.matchAll(/url\(#([^)]*)\)/g)) expect(ids).toContain(reference[1]);
        expect(generated).not.toMatch(/<(?:script|image|text)\b/);
      }
    }
  });

  test("every expression and optional animation uses the selected theme and shared canvas", () => {
    for (const theme of brandThemes) {
      for (const state of brandStates) {
        for (const animated of [false, true]) {
          const svg = getBrandSvg({ kind: "state", theme, state, animated });
          expect(svg).toContain('viewBox="0 0 560 600"');
          expect(svg).toContain(`fill="${brandPalettes[theme].body}"`);
          expect(svg).toContain(`"${brandPalettes[theme].cream}"`);
          if (animated && ["curious", "thinking", "celebrate"].includes(state)) {
            expect(svg).toContain("prefers-reduced-motion: reduce");
            expect(svg).toContain("animation:none !important");
          } else {
            expect(svg).not.toContain("@keyframes");
          }
        }
      }
    }
  });

  test("app icons have a theme tile, portrait favicons stay square and sources are isolated images", () => {
    for (const theme of brandThemes) {
      const icon = getBrandSvg({ theme });
      expect(icon).toContain('viewBox="0 0 512 512"');
      expect(icon).toContain(`fill="${brandPalettes[theme].tile}"`);
      expect(getBrandSvg({ kind: "favicon", theme })).toContain('viewBox="0 0 512 512"');
      const source = getBrandAsset({ theme });
      expect(source).toStartWith("data:image/svg+xml;charset=utf-8,");
      expect(decodeURIComponent(source.split(",")[1])).toBe(icon);
    }
  });

  test("white mask paint stays pure, while gold accents follow the selected theme", () => {
    expect(recolorBrandSvg('<rect fill="#ffffff"/><path stroke="#FFC845"/>', "citrus-field"))
      .toBe('<rect fill="#ffffff"/><path stroke="#D9C9EE"/>');
  });
});
