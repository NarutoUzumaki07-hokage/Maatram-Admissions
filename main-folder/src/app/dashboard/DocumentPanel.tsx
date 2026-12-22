import { useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize, ZoomIn, ZoomOut } from "lucide-react";
import type { PreprocessorItem } from "@/lib/preprocessor/preprocessorService";
import { fieldName, type Check, type Evidence } from "./review";


type Page = Evidence["pages"][number];

function Canvas({ page, image, check }: {
  page: Page; image?: PreprocessorItem["pages"][number]; check?: Check;
}) {
  const [failed, setFailed] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const [manual, setManual] = useState<number>();
  const box = check?.box;
  const boxes = page.boxes.filter(b => Array.isArray(b) && b.length === 4);
  const width = image?.output_width || Math.max(1, ...boxes.map(b => b[2]), box?.[2] || 0) * 1.05;
  const height = image?.output_height || Math.max(1, ...boxes.map(b => b[3]), box?.[3] || 0) * 1.05;
  const zoom = manual ?? (box ? Math.max(1.2, Math.min(3, width / (2 * (box[2] - box[0] || 1)))) : 1);
  const src = image && !failed ? "/api/preprocessor/image?file=" + encodeURIComponent(image.relative_image_path) : null;

  useLayoutEffect(() => {
    const node = frame.current;
    if (!node) return;
    function center(el: HTMLDivElement) {
      const scale = Math.min(el.clientWidth / width, el.clientHeight / height) * zoom;
      const svg = el.querySelector("svg");
      if (!svg) return;
      svg.style.width = width * scale + "px";
      svg.style.height = height * scale + "px";
      el.scrollLeft = (box ? (box[0] + box[2]) / 2 : width / 2) * scale - el.clientWidth / 2;
      el.scrollTop = (box ? (box[1] + box[3]) / 2 : height / 2) * scale - el.clientHeight / 2;
    }
    center(node);
    const observer = new ResizeObserver(() => center(node));
    observer.observe(node);
    return () => observer.disconnect();
  }, [width, height, zoom, box]);

  return <>
    <div className="ocr-tools">
      <span>{src ? "Document preview" : "OCR layout"}</span>
      <button title="Zoom out" aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => setManual(Math.max(0.5, zoom - 0.25))}><ZoomOut size={16}/></button>
      <span>{Math.round(100 * zoom)}%</span>
      <button title="Zoom in" aria-label="Zoom in" disabled={zoom >= 5} onClick={() => setManual(Math.min(5, zoom + 0.25))}><ZoomIn size={16}/></button>
      <button title="Fit page" aria-label="Fit page" onClick={() => setManual(1)}><Maximize size={16}/></button>
    </div>
    {src || boxes.length || box ? <div className="ocr-canvas" ref={frame} tabIndex={0} aria-label="Scrollable document area">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={fieldName(page.kind) + (check ? " · " + fieldName(check.path) : "")}>
        {src ? <image href={src} width={width} height={height} onError={() => setFailed(true)}/> :
          boxes.map(([x,y,r,b], i) => <rect key={i} x={x} y={y} width={Math.max(0,r-x)} height={Math.max(0,b-y)} fill="#e2e4e7"/>)}
        {box && <rect x={box[0]} y={box[1]} width={Math.max(1,box[2]-box[0])} height={Math.max(1,box[3]-box[1])}
          fill="#ffbf0044" stroke="#b45309" strokeWidth="2" vectorEffect="non-scaling-stroke"/>}
      </svg>
    </div> : <p className="ocr-notice">No page preview available.</p>}
    <p className="ocr-notice">
      {!src && "Original unavailable. This layout shows detected regions only. "}
      {check && (box ? "Highlighted region · " + fieldName(check.path) : "No coordinates for this field.")}
    </p>
  </>;
}

export default function DocumentPanel({ evidence, prep, check }: {
  evidence: Evidence; prep: PreprocessorItem[]; check?: Check;
}) {
  const { pages } = evidence;
  const match = pages.findIndex(p => p.document === check?.document && (!check.page || p.page === check.page));
  const [index, setIndex] = useState(match >= 0 ? match : check?.document ? -1 : 0);
  const page = pages[index];
  const image = page && prep.find(item => item.doc_id === page.document)?.pages.find(p => p.page_number === page.page);
  const selected = match === index ? check : undefined;
  return (
    <section className="ocr-paper" aria-label="Document">
      <div className="ocr-tools">
        <b>{page ? fieldName(page.kind) + " · p. " + page.page : "Document unavailable"}</b>
        <button aria-label="Previous document page" disabled={index <= 0} onClick={() => setIndex(index - 1)}><ChevronLeft size={17}/></button>
        <span>{page ? index + 1 : 0} / {pages.length}</span>
        <button aria-label="Next document page" disabled={index >= pages.length - 1} onClick={() => setIndex(index + 1)}><ChevronRight size={17}/></button>
      </div>
      {page ? <Canvas key={index} page={page} image={image} check={selected}/> :
        <p className="ocr-notice">No linked page is available for this check. Request the source document before confirming a value.</p>}
    </section>
  );
}
