import { useEffect, useState, type RefObject } from "react";
import { Maximize, Minimize, Smartphone } from "lucide-react";
import { IconButton } from "@ossie/ui/components/icon-button";

/** Fullscreen is optional in embedded viewers. Keep playback usable if the host declines. */
export function DemoPlayerSize({ player, phone, onPhone }: {
  player: RefObject<HTMLDivElement | null>;
  phone: boolean;
  onPhone?: () => void;
}) {
  const [full, setFull] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const sync = () => setFull(!!player.current && document.fullscreenElement === player.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, [player]);
  async function toggle() {
    setError(false);
    try {
      if (full) await document.exitFullscreen();
      else await player.current?.requestFullscreen();
    } catch { setError(true); }
  }
  return <>
    {onPhone && <IconButton label={phone ? "Use full width" : "Preview phone width"} variant={phone ? "default" : "neutral"} aria-pressed={phone} onClick={onPhone}><Smartphone /></IconButton>}
    {typeof document !== "undefined" && document.fullscreenEnabled &&
      <IconButton label={full ? "Exit fullscreen" : "Fullscreen"} variant="neutral" onClick={toggle}>{full ? <Minimize /> : <Maximize />}</IconButton>}
    {error && <small role="status">Fullscreen unavailable in this browser.</small>}
  </>;
}
