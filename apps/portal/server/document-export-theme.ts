import type { DocumentExportTheme } from "@ossie/shared";

/** Neutralize semantic colors only: an ancestor filter would also alter screenshot pixels. */
export function neutralThemeCss(css: string): string {
  return css.replace(/#([0-9a-f]{3,8})\b/gi, (color, hex: string) => {
    if (![3, 4, 6, 8].includes(hex.length)) return color;
    const expanded = hex.length <= 4 ? [...hex].map(character => character + character).join("") : hex;
    const channels = [0, 2, 4].map(offset => {
      const channel = parseInt(expanded.slice(offset, offset + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    // Preserve relative luminance within byte rounding, retaining the theme's text contrast.
    const luminance = channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
    const gray = luminance <= 0.0031308 ? luminance * 12.92 : 1.055 * luminance ** (1 / 2.4) - 0.055;
    const encoded = Math.round(gray * 255).toString(16).padStart(2, "0");
    return `#${encoded.repeat(3)}${expanded.slice(6)}`;
  });
}


/** Resolve annotation colors from the same semantic declarations used by the live reader. */
export async function documentExportAnnotationColors(theme: DocumentExportTheme, colors: boolean) {
  const stylesheet = await Bun.file(Bun.resolveSync("@ossie/ui/themes.css", import.meta.dir)).text();
  const css = colors ? stylesheet : neutralThemeCss(stylesheet);
  const preset = new RegExp(`\\[data-ossie-theme="${theme}"\\]\\s*\\{([^}]+)\\}`).exec(css)?.[1];
  if (!preset) throw new Error("This publication theme is unavailable for export.");
  const token = (name: string) => {
    const value = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})\\s*;`, "i").exec(preset)?.[1];
    if (!value) throw new Error("This publication theme is unavailable for export.");
    return value;
  };
  return {
    foreground: token("foreground"), main: token("main"), highlight: token("highlight"),
    mainForeground: token("main-foreground"), surface: token("surface"), secondary: token("secondary-background"),
    border: token("border"),
  };
}
