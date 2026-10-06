import type { DemoCtaRect } from "@ossie/shared";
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
