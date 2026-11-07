import type { ImgHTMLAttributes } from "react";

export type OssieState =
  | "curious"
  | "welcome"
  | "thinking"
  | "working"
  | "celebrate"
  | "wink"
  | "resting"
  | "encourage";

export type OssieProps = Omit<
  ImgHTMLAttributes<HTMLImageElement>,
  "src" | "alt" | "width" | "height"
> & {
  state?: OssieState;
  size?: number | string;
  /** Supply a useful label for meaningful artwork; omit for decorative use. */
  label?: string;
  /** Motion is available for curious, thinking and celebrate. Defaults to off. */
  animated?: boolean;
  /** Copy states/ and animated/ into this public asset directory. */
  assetBase?: string;
};

const animatedFiles: Partial<Record<OssieState, string>> = {
  curious: "ossie-hello-animated.svg",
  thinking: "ossie-thinking-animated.svg",
  celebrate: "ossie-celebrate-animated.svg",
};

/**
 * A single reusable entry point for Ossie's approved character family.
 * SVGs load through <img>, isolating their internal IDs across repeated uses.
 * Animated assets respect prefers-reduced-motion internally.
 */
export function Ossie({
  state = "curious",
  size = 160,
  label,
  animated = false,
  assetBase = "/ossie",
  style,
  ...imageProps
}: OssieProps) {
  const base = assetBase.replace(/\/$/, "");
  const motionFile = animated ? animatedFiles[state] : undefined;
  const src = motionFile
    ? `${base}/animated/${motionFile}`
    : `${base}/states/ossie-${state}.svg`;

  return (
    <img
      {...imageProps}
      src={src}
      alt={label ?? ""}
      aria-hidden={label ? undefined : true}
      width={560}
      height={600}
      decoding="async"
      style={{ display: "inline-block", width: size, height: "auto", ...style }}
    />
  );
}
