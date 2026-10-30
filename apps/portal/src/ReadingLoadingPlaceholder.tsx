import "./reading-loading-placeholder.css";

/** Decorative structure only: no source content, controls or motion. */
export function DocumentReaderLoadingPlaceholder() {
  return <div className="reading-loading-placeholder" data-loading-placeholder="document-reader" aria-hidden="true">
    <div className="reading-loading-block reading-loading-title" />
    <div className="reading-loading-block reading-loading-summary" />
    <div className="reading-loading-modes"><div className="reading-loading-block" /><div className="reading-loading-block" /></div>
    <div className="reading-loading-layout">
      <div className="reading-loading-block reading-loading-contents" />
      <div className="reading-loading-block reading-loading-card" />
    </div>
  </div>;
}

export function SavedDemoLoadingPlaceholder() {
  return <div className="reading-loading-placeholder" data-loading-placeholder="saved-demo" aria-hidden="true">
    <div className="reading-loading-demo-header">
      <div className="reading-loading-demo-titles"><div className="reading-loading-block" /><div className="reading-loading-block" /></div>
      <div className="reading-loading-block reading-loading-demo-actions" />
    </div>
    <div className="reading-loading-block reading-loading-demo-content" />
  </div>;
}

/** Neutral structure within the known screenshot frame; never substitute pixels. */
export function ScreenshotLoadingPlaceholder() {
  return <div className="reading-loading-screenshot" aria-hidden="true">
    <div className="reading-loading-block" /><div className="reading-loading-block" /><div className="reading-loading-block" />
  </div>;
}
