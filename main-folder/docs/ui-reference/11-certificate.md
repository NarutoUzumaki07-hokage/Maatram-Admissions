# Nested certificate quality popup

[Reference index](README.md) · [Shared layout](01-shell.md) · [Card catalogue](18-cards.md)

## Layering and trigger

From an attached file in [General Details](08-inspector.md), keep the inspector mounted underneath a second fixed layer at z=60, 60% black, 12px inset increasing to 24px at 768px. Center a clipped 1024px maximum-width, 88vh maximum-height warm panel. Use a 2px outline, 6px shadow and mono body. Yellow bar shows document title, optional Source Link in a separate tab and black X. Escape or backdrop returns to the underlying inspector.

Find the preprocessing item by exact filename ignoring case, then by category filename tokens. If unmatched or without pages, show the preparation prompt and button. Resume tracking before posting to the preprocessor. Section 7 uses resume and this popup uses process. Keep the busy state and inline failure message. On refresh the code falls back to the first returned item if the previous ID cannot be located. This can show unrelated evidence.

## Prepared state

Split 50/50 from 768px, gap 16px. The left white panel has numbered tabs for multi-page files and a centered contained page at most 58vh high. The right starts with the green ready or red quality-failure banner. Below, a white numbered-by-position checklist uses a pass/fail icon and bold title over explanatory text.

| Line | Derivation |
|---|---|
| Clarity & Focus | Fail if a readability reason contains “blurry” ignoring case |
| Image Size & Framing | Fail for “small” |
| Lighting & Cleanup | Fixed positive copy |
| Pages Found | Count and source filename |

Unreadable pages add a recommended re-upload action. Finish with filename, current page/total, output dimensions and duration. Tab changes update both image and checklist. This overlay differs from [Dashboard's viewer](04-tracking-popup.md) in trigger, stacking, copy and controls.

## Visual reference

### Nested certificate quality popup

![Nested certificate quality popup](screens/certificate.png)

### Unreadable page and replacement guidance

![Unreadable page and replacement guidance](screens/certificate-failed.png)

## Source details

[components/ApplicantInspectorModal.tsx · lines 1177–1386](../../src/components/ApplicantInspectorModal.tsx#L1177-L1386)

<details>
<summary>Show original markup and behavior</summary>

```tsx
      {/* Layered 50/50 Preprocessor Result Popup (z-60) */}
      {activeDocPopup && (
        <div
          className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-3 md:p-6"
          onClick={() => setActiveDocPopup(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Certificate Preprocessor Result"
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FAF9F6] border-2 border-black rounded-[2px] shadow-[6px_6px_0_#000] w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden font-mono text-xs"
          >
            <div className="bg-[#FFE600] border-b-2 border-black px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sm">{activeDocPopup.label} — Preprocessor Quality Check</span>
                {activeDocPopup.driveRef && /^https?:\/\//i.test(activeDocPopup.driveRef) && (
                  <a
                    href={activeDocPopup.driveRef}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-black text-[10px] font-bold underline"
                  >
                    Source Link <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveDocPopup(null)}
                className="p-1.5 bg-black text-[#FFE600] border border-black rounded-[2px] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto">
              {!activeDocPopup.matched || activeDocPopup.matched.pages.length === 0 ? (
                <div className="bg-white border-2 border-black p-6 text-center space-y-3">
                  <div className="font-bold">This document has not been checked yet.</div>
                  <p className="text-black/65 text-[11px]">
                    Click below to clean the image and verify it is readable before OCR.
                  </p>
                  <button
                    type="button"
                    disabled={runningPrep}
                    onClick={() => triggerPreprocessor("process")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FFE600] border-2 border-black shadow-[2px_2px_0_#000] font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-4 h-4" />
                    {runningPrep ? "Checking Document..." : "Check & Clean Document Now"}
                  </button>
                </div>
              ) : (
                (() => {
                  const matched = activeDocPopup.matched!;
                  const page = matched.pages[activePageIdx] ?? matched.pages[0];
                  const readable = page.readability_status === "READABLE";
                  const tooBlurry = page.readability_reasons.some((r) => r.toLowerCase().includes("blurry"));
                  const tooSmall = page.readability_reasons.some((r) => r.toLowerCase().includes("small"));

                  if (!readable) {
                    console.warn(
                      `[Preprocessor Quality Warning] ${activeDocPopup.label} (${matched.original_filename}) Page ${page.page_number}:`,
                      page.readability_reasons
                    );
                  }

                  return (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                      {/* Left 50%: Cleaned Document Viewer */}
                      <div className="space-y-2.5">
                        {matched.pages.length > 1 && (
                          <div className="flex flex-wrap gap-1.5">
                            {matched.pages.map((p, idx) => (
                              <button
                                key={p.page_number}
                                type="button"
                                onClick={() => setActivePageIdx(idx)}
                                className={`px-2.5 py-1 border-2 border-black text-[11px] font-bold cursor-pointer ${
                                  activePageIdx === idx ? "bg-[#FFE600]" : "bg-white"
                                }`}
                              >
                                Page {p.page_number}
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="bg-white border-2 border-black p-2 shadow-[3px_3px_0_#000]">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={`/api/preprocessor/image?file=${encodeURIComponent(page.relative_image_path)}`}
                            alt={`Cleaned ${activeDocPopup.label}`}
                            className="w-full max-h-[58vh] object-contain border border-black/15"
                          />
                        </div>
                      </div>

                      {/* Right 50%: Non-Technical Plain-English Summary */}
                      <div className="space-y-3">
                        <div
                          className={`p-3.5 border-2 border-black shadow-[3px_3px_0_#000] flex items-center gap-2.5 ${
                            readable ? "bg-[#16A34A] text-white" : "bg-[#DC2626] text-white"
                          }`}
                        >
                          {readable ? (
                            <CheckCircle2 className="w-5 h-5 shrink-0" />
                          ) : (
                            <XCircle className="w-5 h-5 shrink-0" />
                          )}
                          <div>
                            <div className="font-bold text-sm">
                              {readable ? "Clear & Ready for Next Step" : "Action Needed — Document Unclear"}
                            </div>
                            <div className="text-[11px] opacity-90">
                              {readable
                                ? "This document passed quality checks and is queued for data reading."
                                : "This document may not be read accurately. Admin review is required."}
                            </div>
                          </div>
                        </div>

                        <div className="bg-white border-2 border-black p-3.5 shadow-[3px_3px_0_#000] space-y-2.5">
                          <div className="font-bold uppercase text-[11px] border-b border-black/20 pb-1.5">
                            Quality Checklist
                          </div>

                          <div className="flex items-start gap-2">
                            {tooBlurry ? (
                              <XCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                            ) : (
                              <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                            )}
                            <div>
                              <div className="font-bold">Clarity &amp; Focus</div>
                              <div className="text-[11px] text-black/70">
                                {tooBlurry
                                  ? "Image looks too blurry or out of focus to read text reliably."
                                  : "Text and details look sharp and easy to read."}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-start gap-2">
                            {tooSmall ? (
                              <XCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                            ) : (
                              <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                            )}
                            <div>
                              <div className="font-bold">Image Size &amp; Framing</div>
                              <div className="text-[11px] text-black/70">
                                {tooSmall
                                  ? "Image is too small or low-resolution — details may be cut off."
                                  : "Full page captured at good resolution."}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-start gap-2">
                            <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                            <div>
                              <div className="font-bold">Lighting &amp; Cleanup</div>
                              <div className="text-[11px] text-black/70">
                                Uneven shadows fixed, background noise removed, and borders trimmed.
                              </div>
                            </div>
                          </div>

                          <div className="flex items-start gap-2">
                            <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                            <div>
                              <div className="font-bold">Pages Found</div>
                              <div className="text-[11px] text-black/70">
                                {matched.page_count} page{matched.page_count === 1 ? "" : "s"} prepared from{" "}
                                <b>{matched.original_filename}</b>.
                              </div>
                            </div>
                          </div>
                        </div>

                        {!readable && (
                          <div className="bg-[#FEF2F2] border-2 border-[#DC2626] p-3 text-[#991B1B] space-y-1">
                            <div className="font-bold flex items-center gap-1.5">
                              <AlertTriangle className="w-4 h-4 shrink-0" />
                              Recommended Admin Action
                            </div>
                            <p className="text-[11px]">
                              Ask the applicant to re-upload a clear, well-lit photo or PDF of their{" "}
                              <b>{activeDocPopup.label}</b>.
                            </p>
                          </div>
                        )}

                        <div className="text-[10px] text-black/55 pt-1">
                          File: {matched.original_filename} · Page {page.page_number}/{matched.page_count} ·{" "}
                          {page.output_width}×{page.output_height}px · Processed in {matched.duration_ms ?? 0} ms
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
```

</details>
