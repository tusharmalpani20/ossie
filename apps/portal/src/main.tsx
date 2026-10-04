import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { parseDocumentPreviewPath, parsePublicLinkPath } from "@ossie/shared";
import { PrivateDocumentEmbedPreview, PublicDocumentReader } from "./PublicDocumentReader";
import { useBrowserLocation } from "./navigation";
import "@ossie/ui/styles.css";

function Root() {
  const route = useBrowserLocation();
  const pathname = route.split("?")[0]!;
  const preview = parseDocumentPreviewPath(pathname);
  if (preview) return <PrivateDocumentEmbedPreview {...preview} />;
  const candidate = /^\/([^/]+)\/([^/]+)\/share\/([^/]+)$/.exec(pathname);
  const path = parsePublicLinkPath(pathname) ?? (candidate ? {
    organizationSlug: candidate[1]!, projectSlug: candidate[2]!, linkSlug: candidate[3]!,
  } : null);
  // Mount public reading before the workspace's session and internal-theme effects.
  // Malformed four-part public addresses also get the generic public denial.
  return path ? <PublicDocumentReader orgSlug={path.organizationSlug}
    projectSlug={path.projectSlug} linkSlug={path.linkSlug} /> : <App />;
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
