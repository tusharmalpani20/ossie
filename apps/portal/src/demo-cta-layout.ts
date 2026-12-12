import { intersectDemoCropRectangle, type DemoCtaRect, type DocumentCrop } from "@ossie/shared";
/** Display fitting never writes the authored source rectangle. */
export function fitDemoCtaButton(rect: DemoCtaRect, width: number, height: number, labelHeight: number, labelWidth = 0) {
  const buttonWidth = Math.min(width, Math.max(44, rect.width * width, labelWidth));
  const buttonHeight = Math.min(height, Math.max(44, rect.height * height, labelHeight));
  const left = Math.max(0, Math.min(rect.x * width, width - buttonWidth));
  const top = Math.max(0, Math.min(rect.y * height, height - buttonHeight));
  return { left, top, width: buttonWidth, height: buttonHeight,
    fitted: left !== rect.x * width || top !== rect.y * height || buttonWidth !== rect.width * width || buttonHeight !== rect.height * height,
    overflow: labelHeight > buttonHeight };
}

/** Keep the hit area fixed. Only the label moves when a crop cuts off an edge. */
export function croppedCtaLabel(button: ReturnType<typeof fitDemoCtaButton>, crop: DocumentCrop,
  width: number, height: number, labelWidth: number, labelHeight: number, authoredWidth = button.width) {
  // Preserve intentionally wide buttons. If text alone would more than
  // double the target and cover most of the visible image, put it below.
  if (button.width > 2 * authoredWidth && button.width > crop.width * width / 2)
    return { translate: "none", tooSmall: true };
  const left = Math.max(0, crop.x * width - button.left);
  const top = Math.max(0, crop.y * height - button.top);
  const right = Math.max(0, button.left + button.width - (crop.x + crop.width) * width);
  const bottom = Math.max(0, button.top + button.height - (crop.y + crop.height) * height);
  // A long title can consume the full frame even with no horizontal crop.
  if (left + top + right + bottom < 0.5 && labelWidth <= button.width && labelHeight <= button.height) return;
  return {
    translate: `${(left - right) / 2}px ${(top - bottom) / 2}px`,
    tooSmall: button.width - left - right < labelWidth || button.height - top - bottom < labelHeight,
  };
}

/** A narrow visible edge still needs a reachable, in-crop target. Never let the
 * hidden label stretch a compact button over the screenshot. */
export function compactCtaBounds(rect: DemoCtaRect, crop: DocumentCrop, width: number, height: number) {
  const visible = intersectDemoCropRectangle(rect, crop);
  if (!visible) return;
  const size = Math.min(44, crop.width * width, crop.height * height);
  const centerX = (visible.x + visible.width / 2) * width;
  const centerY = (visible.y + visible.height / 2) * height;
  return {
    left: Math.max(crop.x * width, Math.min(centerX - size / 2, (crop.x + crop.width) * width - size)),
    top: Math.max(crop.y * height, Math.min(centerY - size / 2, (crop.y + crop.height) * height - size)),
    width: size,
    height: size,
  };
}
