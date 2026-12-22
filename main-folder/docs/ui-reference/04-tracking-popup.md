# Cleaned-page viewer on Dashboard

[Reference index](README.md) · [Shared layout](01-shell.md) · [Card catalogue](18-cards.md)

## Entry and frame

Open from the [tracking table](03-tracking.md). This is a dashboard-specific overlay. Place a fixed 50% black backdrop at z=50 with 12px inset growing to 24px at 768px. Center a warm-white, black-edged flex column at most 896px wide and 90vh high with a 6px hard shadow and clipped corners. The header stays outside the scrolling body.

- Yellow title bar contains filename, processing badge, applicant and page count, then a black close square. Backdrop, X and Escape clear selection. Interior clicks stop propagation.
- If pages are absent, show the instruction to run Preprocess / Retry. Otherwise show one bordered button per page with number and readability. Active is yellow. Keep duration in ms on the opposite edge.
- The status strip combines a green check and queue message or red cross and reasons joined by semicolons. Opposite it show input width × height, output width × height and blur variance.
- Center the cleaned page in a white frame. Use the selected page’s encoded relative path in `/api/preprocessor/image?file=…`, maximum height 55vh and contain sizing. A missing index falls back to the first page.

Clicking another page changes the image, reason strip and measurements together. Unlike [the inspector certificate overlay](11-certificate.md) this viewer presents technical measurements in a single vertical stack.

## Visual reference

### Cleaned-page viewer on Dashboard

![Cleaned-page viewer on Dashboard](screens/tracking-popup.png)

## Source details

[components/FetchedDocumentsBlock.tsx · lines 527–638](../../src/components/FetchedDocumentsBlock.tsx#L527-L638)

<details>
<summary>Show original markup and behavior</summary>

```tsx
      {/* On-Click Preprocessor Result Popup Modal */}
      {selectedPrep && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 md:p-6"
          onClick={() => setSelectedPrep(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Preprocessor Result Inspector"
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FAF9F6] border-2 border-black rounded-[2px] shadow-[6px_6px_0_#000] w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="bg-[#FFE600] border-b-2 border-black px-4 py-3 flex flex-wrap items-center justify-between gap-2 font-mono">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sm">{selectedPrep.original_filename}</span>
                <span
                  className={`px-2 py-0.5 border border-black text-[10px] font-bold uppercase ${statusBadge(
                    selectedPrep.processing_status
                  )}`}
                >
                  {selectedPrep.processing_status}
                </span>
                <span className="text-[11px] text-black/75">
                  {selectedPrep.applicant_name} · Attempts: {selectedPrep.attempts}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPrep(null)}
                className="p-1.5 bg-black text-[#FFE600] border border-black rounded-[2px] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 font-mono text-xs">
              {selectedPrep.pages.length === 0 ? (
                <div className="bg-white border-2 border-black p-6 text-center text-black/65">
                  No preprocessed pages yet. Click <b>Preprocess / Retry</b> to generate cleaned images.
                </div>
              ) : (
                <>
                  {/* Page Tabs */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {selectedPrep.pages.map((p, idx) => (
                        <button
                          key={p.page_number}
                          type="button"
                          onClick={() => setSelectedPageIdx(idx)}
                          className={`px-2.5 py-1 border-2 border-black text-[11px] font-bold cursor-pointer ${
                            selectedPageIdx === idx ? "bg-[#FFE600]" : "bg-white hover:bg-[#FAF9F6]"
                          }`}
                        >
                          Page {p.page_number} · {p.readability_status}
                        </button>
                      ))}
                    </div>
                    <div className="text-[11px] text-black/70">
                      Duration: {selectedPrep.duration_ms ?? 0} ms
                    </div>
                  </div>

                  {(() => {
                    const page = selectedPrep.pages[selectedPageIdx] ?? selectedPrep.pages[0];
                    const readable = page.readability_status === "READABLE";
                    return (
                      <div className="space-y-3">
                        <div
                          className={`p-3 border-2 border-black flex flex-wrap items-center justify-between gap-2 ${
                            readable ? "bg-[#DDF5E6] text-[#14532D]" : "bg-[#FEE2E2] text-[#991B1B]"
                          }`}
                        >
                          <div className="flex items-center gap-2 font-bold">
                            {readable ? (
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                            ) : (
                              <XCircle className="w-4 h-4 shrink-0" />
                            )}
                            <span>
                              {readable
                                ? "READABLE — Queued for Block 4 OCR Reader"
                                : `UNREADABLE — Sent for Manual Review (${page.readability_reasons.join("; ")})`}
                            </span>
                          </div>
                          <div className="text-[11px]">
                            Input: {page.original_width}×{page.original_height} → Output: {page.output_width}×
                            {page.output_height} · Blur var: {page.blur_variance}
                          </div>
                        </div>

                        <div className="bg-white border-2 border-black p-2 shadow-[3px_3px_0_#000]">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={`/api/preprocessor/image?file=${encodeURIComponent(page.relative_image_path)}`}
                            alt={`Preprocessed page ${page.page_number}`}
                            className="max-h-[55vh] mx-auto object-contain border border-black/20"
                          />
                        </div>
                      </div>
                    );
                  })()}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
```

</details>
