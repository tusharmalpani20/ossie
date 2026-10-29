import { useSyncExternalStore } from "react";

export const beforeNavigateEvent = "ossie:before-navigate";
export type NavigationRequest = CustomEvent<{
  destination: string;
  proceed: () => void;
}>;
const acceptedEvent = "ossie:navigated";
const currentPath = () => location.pathname + location.search;
let acceptedPath = currentPath();
let acceptedHref = location.href;
let currentIndex = Number(history.state?.ossieNavigationIndex) || 0;
let restoring = false;
let resumeAfterRestore: (() => void) | null = null;
let bypassNextTraversal = false;
history.replaceState(
  { ...history.state, ossieNavigationIndex: currentIndex },
  "",
);

/** Full accepted URL, including hash, for strict deep-link parsers. */
export const acceptedBrowserHref = () => acceptedHref;
function publish() {
  acceptedPath = currentPath();
  acceptedHref = location.href;
  window.dispatchEvent(new Event(acceptedEvent));
}
function permitted(destination: string, action: () => void) {
  let completed = false;
  const proceed = () => {
    if (!completed) {
      completed = true;
      action();
    }
  };
  const request: NavigationRequest = new CustomEvent(beforeNavigateEvent, {
    cancelable: true,
    detail: { destination, proceed },
  });
  if (window.dispatchEvent(request)) proceed();
}
// Session/view-changing shell actions must ask editors before they mutate state.
// Guarding only the navigation afterward would already have discarded that state.
export function guardNavigationAction(destination: string, action: () => void) {
  permitted(destination, action);
}
window.addEventListener("popstate", (event) => {
  if (restoring) {
    restoring = false;
    const resume = resumeAfterRestore;
    resumeAfterRestore = null;
    resume?.();
    return;
  }
  const nextIndex =
    typeof event.state?.ossieNavigationIndex === "number"
      ? event.state.ossieNavigationIndex
      : currentIndex - 1;
  const destination = currentPath();
  if (bypassNextTraversal) {
    bypassNextTraversal = false;
    currentIndex = nextIndex;
    publish();
    return;
  }
  const delta = nextIndex - currentIndex;
  let completed = false;
  const proceed = () => {
    if (completed) return;
    completed = true;
    const resume = () => {
      bypassNextTraversal = true;
      history.go(delta);
    };
    if (restoring) resumeAfterRestore = resume;
    else resume();
  };
  const request: NavigationRequest = new CustomEvent(beforeNavigateEvent, {
    cancelable: true,
    detail: { destination, proceed },
  });
  if (window.dispatchEvent(request) || delta === 0) {
    currentIndex = nextIndex;
    publish();
  } else {
    // Restore the old history entry before React can unmount a dirty editor.
    restoring = true;
    history.go(-delta);
  }
});
const subscribe = (notify: () => void) => {
  window.addEventListener(acceptedEvent, notify);
  return () => window.removeEventListener(acceptedEvent, notify);
};
export function useBrowserLocation() {
  return useSyncExternalStore(subscribe, () => acceptedPath);
}
export function navigate(path: string, replace = false, onAccepted?: () => void) {
  permitted(path, () => {
    if (replace)
      history.replaceState(
        { ...history.state, ossieNavigationIndex: currentIndex },
        "",
        path,
      );
    else {
      currentIndex++;
      history.pushState({ ossieNavigationIndex: currentIndex }, "", path);
    }
    publish();
    // Context-changing shell actions run after this single accepted transition,
    // rather than asking a dirty editor again before the session mutation.
    onAccepted?.();
  });
}
