import { displayedDocumentArrow } from "@ossie/shared";
import type { DocumentAnnotation } from "@ossie/shared";
for (const source of document.querySelectorAll<HTMLElement>(".document-annotated-source")) {
  const svg = source.querySelector("svg");
  if (!svg)
    continue;
  const marks = JSON.parse(source.dataset.annotations ?? "[]") as DocumentAnnotation[];
  const draw = () => {
    const { width, height } = source.getBoundingClientRect();
    if (!width || !height)
      return;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    for (const [index, mark] of marks.entries()) {
      const group = svg.querySelector(`[data-mark="${index}"]`);
      if (!group)
        continue;
      if (mark.type === "arrow") {
        const points = displayedDocumentArrow(mark, {
          width,
          height
        }), line = group.querySelector("line"), head = group.querySelector("polygon");
        for (const [key, value] of Object.entries({
          x1: points.start.x,
          y1: points.start.y,
          x2: points.end.x,
          y2: points.end.y
        }))
          line?.setAttribute(key, String(value));
        head?.setAttribute("points", points.head.map(p => `${p.x},${p.y}`).join(" "));
      }
      else {
        const rect = mark.type === "blur" ? svg.querySelector(`#clip-${source.dataset.number}-${index} rect`) : group;
        for (const [key, value] of Object.entries({
          x: mark.x * width,
          y: mark.y * height,
          width: mark.width * width,
          height: mark.height * height
        }))
          rect?.setAttribute(key, String(value));
        if (mark.type === "blur") {
          const image = group.querySelector("image");
          image?.setAttribute("width", String(width));
          image?.setAttribute("height", String(height));
        }
      }
    }
    const filter = svg.querySelector("filter");
    if (filter) {
      for (const [key, value] of Object.entries({
        x: -width * 0.024,
        y: -width * 0.024,
        width: width * 1.048,
        height: height + width * 0.048
      }))
        filter.setAttribute(key, String(value));
      filter.querySelector("feGaussianBlur")?.setAttribute("stdDeviation", `${width * 0.008} ${width * 0.008}`);
    }
  };
  new ResizeObserver(draw).observe(source);
  draw();
}
