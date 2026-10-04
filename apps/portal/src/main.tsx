import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { parseDemoPreviewPath, parseDocumentPreviewPath, parsePublicLinkPath } from "@ossie/shared";
import { PrivateDocumentEmbedPreview } from "./PublicDocumentReader";
import { PrivateDemoEmbedPreview, PublicLinkReader } from "./PublicLinkReader";
import { useBrowserLocation } from "./navigation";
import "@ossie/ui/styles.css";

function Root() {
  const route = useBrowserLocation();
  const pathname = route.split("?")[0]!;
  const preview = parseDocumentPreviewPath(pathname);
  if (preview) return <PrivateDocumentEmbedPreview {...preview} />;
  const demoPreview = parseDemoPreviewPath(pathname);
  if (demoPreview) return <PrivateDemoEmbedPreview {...demoPreview} />;
  const candidate = /^\/([^/]+)\/([^/]+)\/share\/([^/]+)$/.exec(pathname);
  const path = parsePublicLinkPath(pathname) ?? (candidate ? {
    organizationSlug: candidate[1]!, projectSlug: candidate[2]!, linkSlug: candidate[3]!,
  } : null);
  // Mount public reading before the workspace's session and internal-theme effects.
  // Malformed four-part public addresses also get the generic public denial.
  return path ? <PublicLinkReader orgSlug={path.organizationSlug}
    projectSlug={path.projectSlug} linkSlug={path.linkSlug} /> : <App />;
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
