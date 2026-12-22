# Inspector tab 3 · Verification & Match

[Reference index](README.md) · [Shared layout](01-shell.md) · [Card catalogue](18-cards.md)

## Frame and data

Reuse [the inspector](08-inspector.md) and the geometry of [OCR & Quality](09-quality.md). Replace the mode buttons with the parser action and retain the document selectors. If there are no items point back to tab 2. With a selected item awaiting raw JSON show Loading verification…. The checkpoint action posts to `/api/parser`. Displayed comparisons come from [parseAndValidateDocument](../../src/lib/parser/parserValidator.ts) using the selected page, raw detections, layout features and current mapped applicant.

## Right stack and proof selection

1. Combine subjects first and fields second. Preserve label, key, typed value, document value, note, verdict and bounding box. Nonmatches are problems. Count an extra issue for an explicitly failed total-versus-subject-sum test.
2. Use a green ALL MATCHED band or a red CHECK REQUIRED band. Default to problem rows. Show All and Issues Only toggle the list. Counts can differ from the banner because a failed sum is an extra issue.
3. Show one deterministic highlighted explanation. Priority is first mismatch, first OCR conflict, any matches, then detected layout. Include sum confirmation where present. Under it place compact buttons for matched fields, then bordered issue cards with typed and document values, notes and verdict tags.
4. Preserve match, mismatch, OCR conflict, missing-in-OCR, missing-in-form and out-of-range verdicts. Clicking a pill or row toggles its focused key. Draw all available boxes on the left image, even if a row is filtered out. Pad by 4 image pixels on each side. Use green/red fill and 3px strokes, switching to yellow fill and 6px stroke when focused. No box is drawn for absent coordinates.

## Visual reference

### Inspector tab 3 · Verification & Match

![Inspector tab 3 · Verification & Match](screens/match.png)

## Source details

[components/ApplicantInspectorModal.tsx · lines 446–696](../../src/components/ApplicantInspectorModal.tsx#L446-L696)

<details>
<summary>Show original markup and behavior</summary>

```tsx
            {mainTab === "parsed" ? (
              <div className="h-full flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex flex-wrap gap-1.5">
                    {ocrItems.map((item, idx) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          setSelectedOcrDocIdx(idx);
                          setShowAllParsed(false);
                          setFocusedVerifiedKey(null);
                        }}
                        className={`px-2.5 py-1 border-2 border-black text-[11px] font-bold cursor-pointer ${
                          selectedOcrDocIdx === idx ? "bg-[#FFE600] shadow-[2px_2px_0_#000]" : "bg-white hover:bg-[#FAF9F6]"
                        }`}
                      >
                        {getGenericDocPillLabel(item, idx)}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={runningParser || ocrItems.length === 0}
                    onClick={async () => {
                      setRunningParser(true);
                      try {
                        await fetch("/api/parser", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ action: "run" }),
                        });
                      } finally {
                        setRunningParser(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-black text-[#FFE600] border border-black text-[10px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3" />
                    {runningParser ? "Saving..." : "Save Checkpoint"}
                  </button>
                </div>

                {!activeOcrItem || !rawOcr ? (
                  <div className="bg-white border-2 border-black p-6 text-center text-black/65">
                    {ocrItems.length === 0
                      ? "Run OCR & Quality (Tab 2) first to verify and match document values."
                      : "Loading verification..."}
                  </div>
                ) : (() => {
                  const matchedPrep = prepItems.find((p) => p.doc_id === activeOcrItem.doc_id);
                  const prepPage = matchedPrep?.pages.find((p) => p.page_number === activeOcrItem.page_number);
                  const parsed = parseAndValidateDocument({
                    docId: activeOcrItem.doc_id,
                    sourceFileReference: activeOcrItem.source_file_reference,
                    pageNumber: activeOcrItem.page_number,
                    fullText: rawOcr.full_text,
                    detections: rawOcr.detections,
                    layoutFeatures: prepPage?.layout_features,
                    applicant: record.mapped,
                  });

                  const allRows = [
                    ...parsed.subjects.map((s) => ({
                      key: s.subject,
                      label: s.subject,
                      typed: s.form_marks !== null ? String(s.form_marks) : "—",
                      doc: s.ocr_marks !== null ? String(s.ocr_marks) : "—",
                      note: s.note,
                      verdict: s.verdict,
                      bbox: s.bbox,
                    })),
                    ...parsed.fields.map((f) => ({
                      key: f.field,
                      label: f.field,
                      typed: f.form_value ?? "—",
                      doc: f.ocr_value ?? "—",
                      note: null as string | null,
                      verdict: f.verdict,
                      bbox: f.bbox,
                    })),
                  ];

                  const problemRows = allRows.filter((r) => r.verdict !== "match");
                  const matchedRows = allRows.filter((r) => r.verdict === "match");
                  const firstMismatch = problemRows.find((r) => r.verdict === "mismatch");
                  const firstConflict = problemRows.find((r) => r.verdict === "ocr_conflict");
                  const issuesCount = problemRows.length + (parsed.total_matches_sum === false ? 1 : 0);
                  const visibleRows = showAllParsed ? allRows : problemRows;

                  return (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 flex-1 min-h-0">
                      {/* Left 50%: Document Proof with Verified Field Highlights */}
                      <div className="bg-white border-2 border-black p-2 shadow-[3px_3px_0_#000] flex items-center justify-center overflow-hidden max-h-[65vh]">
                        <div className="relative h-full max-h-[61vh] flex items-center justify-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={`/api/preprocessor/image?file=${encodeURIComponent(activeOcrItem.cleaned_image_path)}`}
                            alt={activeOcrItem.source_file_reference}
                            className="max-h-[61vh] w-auto object-contain block"
                          />
                          <svg
                            viewBox={`0 0 ${rawOcr.image_width} ${rawOcr.image_height}`}
                            className="absolute inset-0 w-full h-full pointer-events-none"
                          >
                            {allRows.map((r) => {
                              if (!r.bbox) return null;
                              const [x0, y0, x1, y1] = r.bbox;
                              const isFocused = focusedVerifiedKey === r.key;
                              const isMatch = r.verdict === "match";
                              return (
                                <rect
                                  key={r.key}
                                  x={x0 - 4}
                                  y={y0 - 4}
                                  width={Math.max(4, x1 - x0 + 8)}
                                  height={Math.max(4, y1 - y0 + 8)}
                                  fill={isFocused ? "rgba(255,230,0,0.45)" : isMatch ? "rgba(22,163,74,0.12)" : "rgba(220,38,38,0.18)"}
                                  stroke={isFocused ? "#FFE600" : isMatch ? "#16A34A" : "#DC2626"}
                                  strokeWidth={isFocused ? 6 : 3}
                                />
                              );
                            })}
                          </svg>
                        </div>
                      </div>

                      {/* Right 50%: Conditional Highlighted Summary + Exception Cards */}
                      <div className="flex flex-col gap-2.5 overflow-y-auto max-h-[65vh]">
                        {/* 1-Line Verdict Banner */}
                        <div
                          className={`p-3 border-2 border-black shadow-[3px_3px_0_#000] flex flex-wrap items-center justify-between gap-2 ${
                            issuesCount === 0 ? "bg-[#16A34A] text-white" : "bg-[#DC2626] text-white"
                          }`}
                        >
                          <div className="font-bold text-sm">
                            {issuesCount === 0
                              ? `ALL MATCHED (${matchedRows.length}/${allRows.length})`
                              : `${issuesCount} ISSUE(S) — CHECK REQUIRED`}
                          </div>
                          {allRows.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setShowAllParsed((v) => !v)}
                              className="px-2.5 py-1 bg-white text-black border border-black text-[10px] font-bold cursor-pointer"
                            >
                              {showAllParsed ? `Issues Only (${problemRows.length})` : `Show All (${allRows.length})`}
                            </button>
                          )}
                        </div>

                        {/* Deterministic Conditional Highlighted Summary (No AI) */}
                        <div className="bg-white border-2 border-black p-3 shadow-[3px_3px_0_#000] leading-relaxed text-xs">
                          {firstMismatch ? (
                            <span>
                              <mark className="bg-[#FEE2E2] text-[#991B1B] px-1 font-bold">{problemRows.length} issue</mark>{" "}
                              found: Student typed{" "}
                              <mark className="bg-[#FFE600] px-1 font-bold">{firstMismatch.typed}</mark> for{" "}
                              <mark className="bg-[#FFE600] px-1 font-bold">{firstMismatch.label}</mark>, but document shows{" "}
                              <mark className="bg-[#FEE2E2] text-[#991B1B] px-1 font-bold">{firstMismatch.doc}</mark>.
                            </span>
                          ) : firstConflict ? (
                            <span>
                              Verify{" "}
                              <mark className="bg-[#FFE600] px-1 font-bold">{firstConflict.label}</mark>: Printed words confirm{" "}
                              <mark className="bg-[#DDF5E6] text-[#14532D] px-1 font-bold">{firstConflict.doc}</mark>{" "}
                              {parsed.total_matches_sum && parsed.computed_subject_sum !== null && (
                                <>
                                  and marks sum to{" "}
                                  <mark className="bg-[#DDF5E6] text-[#14532D] px-1 font-bold">{parsed.computed_subject_sum}</mark>
                                </>
                              )}
                              .
                            </span>
                          ) : matchedRows.length > 0 ? (
                            <span>
                              All{" "}
                              <mark className="bg-[#DDF5E6] text-[#14532D] px-1 font-bold">{matchedRows.length} checked fields</mark>{" "}
                              match the application form
                              {parsed.total_matches_sum && parsed.computed_subject_sum !== null && (
                                <>
                                  {" "}and sum check{" "}
                                  <mark className="bg-[#FFE600] px-1 font-bold">
                                    {parsed.computed_subject_sum} = {parsed.ocr_printed_total ?? parsed.ocr_printed_total_words}
                                  </mark>{" "}
                                  passed
                                </>
                              )}
                              .
                            </span>
                          ) : (
                            <span>
                              Document layout identified as{" "}
                              <mark className="bg-[#FFE600] px-1 font-bold">{parsed.layout_type.replace(/_/g, " ")}</mark>; no form marks to compare.
                            </span>
                          )}
                        </div>

                        {/* Matched Pills Summary */}
                        {matchedRows.length > 0 && !showAllParsed && (
                          <div className="bg-white border-2 border-black p-2.5 flex flex-wrap items-center gap-1.5">
                            {matchedRows.map((m) => (
                              <button
                                key={m.key}
                                type="button"
                                onClick={() => setFocusedVerifiedKey((cur) => (cur === m.key ? null : m.key))}
                                className={`px-2 py-0.5 border border-black text-[11px] font-bold cursor-pointer ${
                                  focusedVerifiedKey === m.key
                                    ? "bg-[#FFE600] text-black"
                                    : "bg-[#DDF5E6] text-[#14532D]"
                                }`}
                              >
                                {m.label}: {m.doc} ✓
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Exception-First Issue Cards (Click to Highlight on Image) */}
                        {visibleRows.length > 0 && (
                          <div className="space-y-2">
                            {visibleRows.map((row) => (
                              <div
                                key={row.key}
                                onClick={() => setFocusedVerifiedKey((cur) => (cur === row.key ? null : row.key))}
                                className={`border-2 border-black p-2.5 shadow-[2px_2px_0_#000] flex flex-wrap items-center justify-between gap-2 cursor-pointer ${
                                  focusedVerifiedKey === row.key ? "bg-[#FFE600]" : "bg-white hover:bg-[#FFFDF2]"
                                }`}
                                title="Click to highlight on document image"
                              >
                                <div>
                                  <div className="font-bold text-xs">
                                    {row.label}: Typed{" "}
                                    <mark className="bg-[#FFE600] px-1">{row.typed}</mark> vs Doc{" "}
                                    <mark className="bg-[#FEE2E2] px-1">{row.doc}</mark>
                                  </div>
                                  {row.note && <div className="text-[10px] text-[#991B1B] mt-0.5">{row.note}</div>}
                                </div>
                                <span className={`px-2 py-0.5 border border-black text-[10px] font-bold ${verdictBadge(row.verdict)}`}>
                                  {verdictLabel(row.verdict)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            ) : mainTab === "ocr" ? (
```

</details>
