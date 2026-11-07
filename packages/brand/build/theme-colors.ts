import { readFile, writeFile } from 'node:fs/promises';
import { brandThemes } from '../src/themes';

/** Copy the four selected roles from the UI's canonical palettes for DOM-free SVGs. */
export async function generateThemeColors() {
  const css = await readFile(new URL('../../ui/src/styles/themes.css', import.meta.url), 'utf8');
  const palettes: Record<string, object> = {};
  for (const theme of brandThemes) {
    const block = [...css.matchAll(/\[data-ossie-theme="([^"]+)"\]\s*\{([^}]+)\}/g)]
      .find(match => match[1] === theme && match[2].includes('--main:'))?.[2];
    if (!block) throw new Error(`Missing UI palette: ${theme}`);
    const value = (name: string) => {
      const hex = block.match(new RegExp(`--${name}:\\s*(#[\\da-f]{6})\\s*;`, 'i'))?.[1];
      if (!hex) throw new Error(`Missing ${name} in ${theme}`);
      return hex.toUpperCase();
    };
    const dark = /--native-control-color-scheme:\s*dark/.test(block);
    palettes[theme] = { primary: value('main'), deep: value(dark ? 'background' : 'foreground'),
      soft: value('secondary-background'), accent: value('highlight'), dark };
  }
  await writeFile(new URL('../src/theme-colors.generated.json', import.meta.url), JSON.stringify(palettes, null, 2) + '\n');
}
