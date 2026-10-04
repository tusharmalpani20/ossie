import { ContentShareDialog, type ContentShareDialogCommonProps } from "./ContentShareDialog";
import type { DemoPublication } from "@ossie/shared";
import { useDemoLinks } from "./useDemoLinks";

export type DemoShareDialogProps = ContentShareDialogCommonProps & { publication?: DemoPublication };

/** Demo operations retain their strict kind and controller while Share stays mounted. */
export function DemoShareDialog(props: DemoShareDialogProps) {
  const links = useDemoLinks({ ...props, onBusyChange: undefined });
  return <ContentShareDialog {...props} contentKind="demo" links={links} />;
}
