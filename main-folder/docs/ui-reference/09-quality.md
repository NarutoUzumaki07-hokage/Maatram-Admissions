# Inspector tab 2 · OCR & Quality

[Reference index](README.md) · [Shared layout](01-shell.md) · [Card catalogue](18-cards.md)

## Selection and layout

Use [the inspector frame](08-inspector.md). With no OCR records show a centered “No OCR details generated yet.” block. The Run Preprocessor & OCR Now button resumes preprocessing then OCR, displaying a busy caption. With items show page selectors at left and a three-way box filter at right. Initial page index is zero and initial mode Key Fields. Other modes are Problems Only and All Boxes.

Below, split equally at 768px with a 12px gap. The white left frame is at most 65vh high with the image contained to 61vh. The right stack scrolls at 65vh. Use a single column below that breakpoint. Preserve these bounds as source facts, including potential small-screen clipping.

## Proof and diagnostics

1. Load the cleaned page and `GET /api/ocr/raw?file=…`. Join preprocessing by document ID and page number. Feed text, detections, average confidence and layout features to [evaluateOcrConditions](../../src/lib/ocr/conditionEngine.ts).
2. Overlay SVG on exactly the image rectangle. Its viewBox uses the raw width and height. Each detection uses x0, y0, max(2,x1−x0), max(2,y1−y0). Key fields use translucent yellow with 4px green strokes. Problems use 4px red strokes. Other boxes are slate 1.5px. Mode selects by kind unless an isolated tag is active.
3. Right side starts with Auto-Pass green, Needs Review yellow or critical red, average confidence, layout and layout confidence, plus decision when present. The following white card contains a two-column grid of important fields or a no-anchors message.
4. The final card shows count chips grouped by flag reason. Click to isolate the corresponding rectangles, choose again or clear to remove isolation. Mode changes clear tag selection. Missing raw data keeps the loading diagnostic in place. Check that switching to [Verification & Match](10-match.md) keeps the selected document.

## Visual reference

### Inspector tab 2 · OCR & Quality

![Inspector tab 2 · OCR & Quality](screens/quality.png)

## Source details

[components/ApplicantInspectorModal.tsx · lines 697–916](../../src/components/ApplicantInspectorModal.tsx#L697-L916)

<details>
<summary>Show original markup and behavior</summary>

```tsx
              <div className="h-full flex flex-col gap-2.5">
                {ocrItems.length === 0 ? (
                  <div className="bg-white border-2 border-black p-6 text-center space-y-3">
                    <div className="font-bold">No OCR details generated yet.</div>
                    <button
                      type="button"
                      disabled={runningOcr || runningPrep}
                      onClick={async () => {
                        await triggerPreprocessor("resume");
                        await triggerOcr("resume");
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FFE600] border-2 border-black shadow-[2px_2px_0_#000] font-bold cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-4 h-4" />
                      {runningPrep || runningOcr ? "Running Preprocessor & OCR..." : "Run Preprocessor & OCR Now"}
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                      <div className="flex flex-wrap gap-1.5">
                        {ocrItems.map((item, idx) => (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => {
                              setSelectedOcrDocIdx(idx);
                              setActiveTagFilter(null);
                            }}
                            className={`px-2 py-1 border-2 border-black text-[11px] font-bold cursor-pointer ${
                              selectedOcrDocIdx === idx ? "bg-[#FFE600] shadow-[2px_2px_0_#000]" : "bg-white hover:bg-[#FAF9F6]"
                            }`}
                          >
                            {getGenericDocPillLabel(item, idx)}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {(["key", "problem", "all"] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => {
                              setBoxFilter(mode);
                              setActiveTagFilter(null);
                            }}
                            className={`px-2 py-1 border border-black text-[10px] font-bold uppercase cursor-pointer ${
                              boxFilter === mode ? "bg-black text-[#FFE600]" : "bg-white"
                            }`}
                          >
                            {mode === "key" ? "Key Fields" : mode === "problem" ? "Problems Only" : "All Boxes"}
                          </button>
                        ))}
                      </div>
                    </div>

                    {activeOcrItem && (() => {
                      const matchedPrep = prepItems.find((p) => p.doc_id === activeOcrItem.doc_id);
                      const prepPage = matchedPrep?.pages.find((p) => p.page_number === activeOcrItem.page_number);
                      const condition = rawOcr
                        ? evaluateOcrConditions({
                            fullText: rawOcr.full_text,
                            detections: rawOcr.detections,
                            averageConfidence: activeOcrItem.average_confidence ?? 0,
                            layoutFeatures: prepPage?.layout_features,
                          })
                        : null;

                      return (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 flex-1 min-h-0">
                          {/* Left 50%: Viewport-Locked Image with Filtered Highlighter Boxes */}
                          <div className="bg-white border-2 border-black p-2 shadow-[3px_3px_0_#000] flex items-center justify-center overflow-hidden max-h-[65vh]">
                            <div className="relative h-full max-h-[61vh] flex items-center justify-center">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={`/api/preprocessor/image?file=${encodeURIComponent(activeOcrItem.cleaned_image_path)}`}
                                alt={activeOcrItem.source_file_reference}
                                className="max-h-[61vh] w-auto object-contain block"
                              />
                              {rawOcr && condition && (
                                <svg
                                  viewBox={`0 0 ${rawOcr.image_width} ${rawOcr.image_height}`}
                                  className="absolute inset-0 w-full h-full pointer-events-none"
                                >
                                  {condition.tagged_detections.map((d) => {
                                    if (activeTagFilter && d.tag !== activeTagFilter) return null;
                                    if (!activeTagFilter) {
                                      if (boxFilter === "key" && d.kind !== "key") return null;
                                      if (boxFilter === "problem" && d.kind !== "problem") return null;
                                    }
                                    const [x0, y0, x1, y1] = d.bbox;
                                    const isKey = d.kind === "key";
                                    const isProb = d.kind === "problem";
                                    return (
                                      <rect
                                        key={d.index}
                                        x={x0}
                                        y={y0}
                                        width={Math.max(2, x1 - x0)}
                                        height={Math.max(2, y1 - y0)}
                                        fill={isKey ? "rgba(255,230,0,0.32)" : "none"}
                                        stroke={isKey ? "#16A34A" : isProb ? "#DC2626" : "#64748B"}
                                        strokeWidth={isKey || isProb ? 4 : 1.5}
                                      />
                                    );
                                  })}
                                </svg>
                              )}
                            </div>
                          </div>

                          {/* Right 50%: Compact Viewport-Fit Condition Engine Triage */}
                          <div className="flex flex-col gap-2.5 overflow-y-auto max-h-[65vh]">
                            {condition ? (
                              <>
                                {/* 1. Layout & Verdict Banner */}
                                <div
                                  className={`p-3 border-2 border-black shadow-[3px_3px_0_#000] flex items-center justify-between gap-2 ${
                                    condition.verdict === "Auto-Pass"
                                      ? "bg-[#16A34A] text-white"
                                      : condition.verdict === "Needs Review"
                                      ? "bg-[#FFE600] text-black"
                                      : "bg-[#DC2626] text-white"
                                  }`}
                                >
                                  <div>
                                    <div className="font-bold text-sm">{condition.verdict} · {activeOcrItem.average_confidence ?? 0}%</div>
                                    <div className="text-[11px] opacity-95">
                                      Layout: <b>{condition.layout_label}</b> ({condition.layout_confidence})
                                    </div>
                                  </div>
                                  {activeOcrItem.review_decision && (
                                    <span className="px-2 py-0.5 bg-black text-[#FFE600] text-[10px] font-bold uppercase">
                                      {activeOcrItem.review_decision}
                                    </span>
                                  )}
                                </div>

                                {/* 2. Highlighted Important Words Only */}
                                <div className="bg-white border-2 border-black p-3 shadow-[3px_3px_0_#000] space-y-2">
                                  <div className="font-bold uppercase text-[10px] text-black/70">
                                    Important Highlighted Fields (Condition Engine)
                                  </div>
                                  {condition.key_fields.length === 0 ? (
                                    <div className="text-[11px] text-[#991B1B] font-bold">
                                      No key numeric/ID anchors matched this layout.
                                    </div>
                                  ) : (
                                    <div className="grid grid-cols-2 gap-1.5">
                                      {condition.key_fields.map((kf, i) => (
                                        <div
                                          key={`${kf.label}-${i}`}
                                          className={`px-2 py-1.5 border border-black ${
                                            kf.ok ? "bg-[#FFE600]" : "bg-[#FEE2E2] text-[#991B1B]"
                                          }`}
                                        >
                                          <div className="text-[9px] uppercase font-bold opacity-75">{kf.label}</div>
                                          <div className="font-bold text-xs truncate">{kf.value}</div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                {/* 3. 1-Line Condition Breakdown Chips (Click to Highlight Boxes) */}
                                <div className="bg-white border-2 border-black p-3 shadow-[3px_3px_0_#000] space-y-2">
                                  <div className="flex items-center justify-between">
                                    <span className="font-bold uppercase text-[10px] text-black/70">
                                      Why Boxes Were Flagged (Click chip to isolate)
                                    </span>
                                    {activeTagFilter && (
                                      <button
                                        type="button"
                                        onClick={() => setActiveTagFilter(null)}
                                        className="text-[10px] underline font-bold cursor-pointer"
                                      >
                                        Clear
                                      </button>
                                    )}
                                  </div>
                                  {condition.breakdown.length === 0 ? (
                                    <div className="text-[#14532D] font-bold text-[11px]">0 problem regions detected.</div>
                                  ) : (
                                    <div className="flex flex-wrap gap-1.5">
                                      {condition.breakdown.map((b) => (
                                        <button
                                          key={b.tag}
                                          type="button"
                                          onClick={() =>
                                            setActiveTagFilter((cur) => (cur === b.tag ? null : b.tag))
                                          }
                                          className={`px-2 py-1 border border-black text-[10px] font-bold cursor-pointer ${
                                            activeTagFilter === b.tag
                                              ? "bg-black text-[#FFE600]"
                                              : b.severity === "critical"
                                              ? "bg-[#DC2626] text-white"
                                              : b.severity === "warning"
                                              ? "bg-[#FFE600] text-black"
                                              : "bg-[#FAF9F6] text-black"
                                          }`}
                                        >
                                          {b.tag}: {b.count}
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </>
                            ) : (
                              <div className="bg-white border-2 border-black p-4 text-black/60">
                                Loading Condition Engine diagnostics...
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </>
                )}
              </div>
```

</details>
