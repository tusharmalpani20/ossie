import { createContext, useContext, type ReactNode } from "react";
import type { DemoGuide } from "@ossie/shared";
import { useDemoGuideDestination } from "./useDemoGuideDestination";

type Props = Parameters<typeof useDemoGuideDestination>[0];
const DestinationContext = createContext<ReturnType<typeof useDemoGuideDestination> | null>(null);

/** Keep review/proposal state above the responsive inspector's mounted view. */
export function DemoGuideDestinationOwner({ guide, children, ...props }:
  Omit<Props, "guide"> & { guide: DemoGuide | null; children: ReactNode }) {
  if (!guide) return children;
  return <DestinationController key={guide.id} guide={guide} {...props}>{children}</DestinationController>;
}

function DestinationController({ children, ...props }: Props & { children: ReactNode }) {
  const controller = useDemoGuideDestination(props);
  return <DestinationContext.Provider value={controller}>{children}</DestinationContext.Provider>;
}

export function useDemoGuideDestinationController() {
  const controller = useContext(DestinationContext);
  if (!controller) throw new Error("Guide destination fields require their editor owner.");
  return controller;
}
