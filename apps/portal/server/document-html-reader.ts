import { displayedDocumentArrow } from "@ossie/shared";
import type { DocumentAnnotation, DocumentCrop } from "@ossie/shared";
import { crowdedDocumentRows, documentCalloutConnector, measureDocumentCallouts } from "../src/document-callout-layout";
for (const source of document.querySelectorAll<HTMLElement>(".document-annotated-source")) {
  const svg = source.querySelector("svg");
  if (!svg)
    continue;
  const marks = JSON.parse(source.dataset.annotations ?? "[]") as DocumentAnnotation[];
  const stage = source.closest<HTMLElement>(".document-annotated-stage");
  if (stage) {
    const viewport = stage.firstElementChild!;
    const caption = stage.nextElementSibling!;
    const entries = [...caption.querySelectorAll("li")].sort((a, b) => Number(a.dataset.noteIndex) - Number(b.dataset.noteIndex));
    const ruler = stage.querySelector(".document-callout-measurer")!;
    const callouts = stage.querySelector(".document-image-callouts")!;
    const crop = stage.dataset.calloutCrop ? JSON.parse(stage.dataset.calloutCrop) as DocumentCrop : undefined;
    if (crowdedDocumentRows(marks, crop).length) stage.dataset.rowNotes = "true";
    const namespace = "http://www.w3.org/2000/svg";
    const connectors = document.createElementNS(namespace, "svg");
    connectors.classList.add("document-callout-connectors");
    const labels = marks.map(() => document.createElement("span"));
    const lines = marks.map(() => document.createElementNS(namespace, "polyline"));
    connectors.append(...lines);
    callouts.append(connectors, ...labels);
    const place = () => {
      const bounds = viewport.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return;
      const { positions, right, bottom } = measureDocumentCallouts(stage, viewport, ruler, marks, crop);
      stage.style.paddingRight = `${right}px`;
      stage.style.paddingBottom = `${bottom}px`;
      positions.forEach((position, index) => {
        const label = labels[index]!, line = lines[index]!;
        entries[index]!.classList.toggle("document-callout-screen-reader", !!position);
        label.hidden = !position;
        if (position) {
          label.className = "document-image-note";
          label.style.left = `${position.left}px`;
          label.style.top = `${position.top}px`;
          label.style.width = `${position.width}px`;
          label.textContent = marks[index]!.label;
        }
        const points = documentCalloutConnector(position);
        line.style.display = points ? "" : "none";
        if (points) line.setAttribute("points", points);
      });
      caption.classList.toggle("document-callout-screen-reader", !marks.some(mark => mark.type === "blur") && positions.every(Boolean));
    };
    const observer = new ResizeObserver(place);
    observer.observe(viewport);
    observer.observe(stage);
    for (const label of ruler.children) observer.observe(label);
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
