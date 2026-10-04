import { createContext, useContext, type CSSProperties, type ReactNode } from 'react';
import type { AppearanceChoice } from '@ossie/shared';

const AppearanceContext = createContext<AppearanceChoice | null>(null);

/** React context crosses reader portals; DOM token inheritance does not. */
export function PublicationAppearanceScope({ choice, children }: { choice: AppearanceChoice | null; children: ReactNode }) {
  return <AppearanceContext.Provider value={choice}>{children}</AppearanceContext.Provider>;
}

export function usePublicationAppearanceScope() {
  const choice = useContext(AppearanceContext);
  return choice ? {
    'data-ossie-theme': choice.preset,
    'data-ossie-font-pair': choice.fontPair,
    // Explicit typography avoids inheriting the workspace's already-computed font.
    style: { fontFamily: 'var(--font-body)', color: 'var(--foreground)', background: 'var(--background)' } satisfies CSSProperties,
  } : {};
}
