import { displayedDocumentArrow } from "@ossie/shared";
import type { DocumentAnnotation, DocumentCrop } from "@ossie/shared";
import { documentCalloutGutter, layoutDocumentCallouts } from "../src/document-callout-layout";
for (const source of document.querySelectorAll<HTMLElement>(".document-annotated-source")) {
  const svg = source.querySelector("svg");
  if (!svg)
    continue;
  const marks = JSON.parse(source.dataset.annotations ?? "[]") as DocumentAnnotation[];
  const stage = source.closest<HTMLElement>(".document-annotated-stage");
  if (stage) {
    const viewport = stage.firstElementChild!;
    const caption = stage.nextElementSibling!;
    const entries = [...caption.querySelectorAll("li")];
    const measured = [...stage.querySelectorAll(".document-callout-measurer > span")];
    const callouts = stage.querySelector(".document-image-callouts")!;
    const crop = stage.dataset.calloutCrop ? JSON.parse(stage.dataset.calloutCrop) as DocumentCrop : undefined;
    const namespace = "http://www.w3.org/2000/svg";
    const connectors = document.createElementNS(namespace, "svg");
    connectors.classList.add("document-callout-connectors");
    const labels = marks.map(() => document.createElement("span"));
    const lines = marks.map(() => document.createElementNS(namespace, "line"));
    connectors.append(...lines);
    callouts.append(connectors, ...labels);
    const place = () => {
      const bounds = viewport.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return;
      const positions = layoutDocumentCallouts(bounds, marks, measured.map(node => node.getBoundingClientRect()), crop);
      stage.style.paddingBottom = `${documentCalloutGutter(bounds.height, positions)}px`;
      positions.forEach((position, index) => {
        const label = labels[index]!, line = lines[index]!;
        entries[index]!.classList.toggle("document-callout-screen-reader", position?.kind === "callout");
        label.hidden = !position;
        if (position) {
          label.className = position.kind === "callout" ? "document-callout-label" : "document-callout-number";
          label.style.left = `${position.left}px`;
          label.style.top = `${position.top}px`;
          label.style.width = `${position.width}px`;
          label.style.height = `${position.height}px`;
          label.textContent = position.kind === "callout" ? marks[index]!.label : String(index + 1);
        }
        const { anchor, edge } = position ?? {};
        line.style.display = anchor && edge ? "" : "none";
        if (anchor && edge) {
          line.setAttribute("x1", String(anchor.x));
          line.setAttribute("y1", String(anchor.y));
          line.setAttribute("x2", String(edge.x));
          line.setAttribute("y2", String(edge.y));
        }
      });
      caption.classList.toggle("document-callout-screen-reader", positions.every(position => position?.kind === "callout"));
    };
    const observer = new ResizeObserver(place);
    observer.observe(viewport);
    measured.forEach(label => observer.observe(label));
    place();
  }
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
