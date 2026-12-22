"use client";

import { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import type { ReviewDecisionType, ReviewQueueItem } from "@/lib/review/reviewService";
import { AlertTriangle, CheckCircle2, RefreshCw, XCircle } from "lucide-react";

function severityBadge(sev: ReviewQueueItem["severity"]): string {
  if (sev === "HIGH") return "bg-[#DC2626] text-white";
  if (sev === "MEDIUM") return "bg-[#FFC20E] text-black";
  return "bg-[#FAF8F4] text-black";
}

export default function ManualReviewQueuePage() {
  const [queue, setQueue] = useState<ReviewQueueItem[]>([]);
  const [selected, setSelected] = useState<ReviewQueueItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [reviewerId, setReviewerId] = useState("Admin Reviewer");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    try {
      const res = await fetch("/api/review");
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to load Manual Review Queue.");
      } else {
        const list: ReviewQueueItem[] = data.queue ?? [];
        setQueue(list);
        setSelected((prev) => list.find((q) => q.applicant_id === prev?.applicant_id) ?? list[0] ?? null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error loading queue.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  async function runScorerAndReload() {
    setRefreshing(true);
    setError(null);
    try {
      await fetch("/api/scorer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run" }),
      });
      await loadQueue();
    } finally {
      setRefreshing(false);
    }
  }

  async function submitDecision(decision: ReviewDecisionType) {
    if (!selected) return;
    if (!reason.trim()) {
      setError("Please enter a short review reason before submitting.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicant_id: selected.applicant_id,
          decision,
          reason: reason.trim(),
          reviewer_id: reviewerId.trim() || "Admin Reviewer",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed saving review decision.");
      } else {
        const list: ReviewQueueItem[] = data.queue ?? [];
        setQueue(list);
        setSelected(list.find((q) => q.review_status === "pending") ?? list[0] ?? null);
        setReason("");
        setNotice(`Decision saved for ${selected.applicant_name}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error saving decision.");
    } finally {
      setSubmitting(false);
    }
  }

  const pendingCount = queue.filter((q) => q.review_status === "pending").length;
  const resolvedCount = queue.filter((q) => q.review_status === "resolved").length;

  return (
    <AppShell
      title="Manual Review Queue"
      subtitle="Prioritized exceptions from Block 6 Scorer (High -> Medium -> Low). Verified applicants skip this queue."
    >
      {/* Top Queue KPIs + Refresh Scorer */}
      <div className="bg-white border border-black/10 p-3.5 rounded-xl flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="px-3 py-1.5 bg-[#FFC20E] border border-black/10 font-bold">
            Pending Review: {pendingCount}
          </div>
          <div className="px-3 py-1.5 bg-[#ECF3EE] text-[#244B34] border border-black/10 font-bold">
            Resolved: {resolvedCount}
          </div>
        </div>
        <button
          type="button"
          disabled={refreshing}
          onClick={runScorerAndReload}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-black text-[#FFC20E] border border-black/10 font-bold cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
          {refreshing ? "Re-Scoring..." : "Refresh Scorer Queue"}
        </button>
      </div>

      {error && (
        <div className="bg-[#F7ECE9] border-2 border-[#DC2626] p-3 text-xs font-mono text-[#7A2E1D] font-bold">
          {error}
        </div>
      )}
      {notice && (
        <div className="bg-[#ECF3EE] border border-black/10 p-3 text-xs font-mono text-[#244B34] font-bold">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-black/10 p-6 text-xs font-mono">Loading Manual Review Queue...</div>
      ) : queue.length === 0 ? (
        <div className="bg-white border border-black/10 p-8 text-center text-xs font-mono space-y-2">
          <CheckCircle2 className="w-8 h-8 text-[#16A34A] mx-auto" />
          <div className="font-bold text-sm">No applicants currently in Manual Review</div>
          <p className="text-black/65">
            All verified applicants skipped review automatically, or click &ldquo;Refresh Scorer Queue&rdquo; after running the pipeline.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 font-mono text-xs">
          {/* Queue List (Sorted HIGH -> MEDIUM -> LOW) */}
          <div className="bg-white border border-black/10 rounded-xl overflow-hidden">
            <div className="px-3 py-2.5 bg-[#FAF8F4] border-b border-black/10 font-bold uppercase text-[11px]">
              Exception Queue ({queue.length})
            </div>
            <div className="divide-y-[1.5px] divide-black/15 max-h-[68vh] overflow-y-auto">
              {queue.map((item) => {
                const active = selected?.applicant_id === item.applicant_id;
                return (
                  <button
                    key={item.applicant_id}
                    type="button"
                    onClick={() => setSelected(item)}
                    className={`w-full text-left p-3 cursor-pointer transition-colors ${
                      active ? "bg-[#FFC20E]/45" : "hover:bg-[#FFFBF0]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">{item.applicant_name}</span>
                      <span className={`px-1.5 py-0.5 border border-black/10 text-[10px] font-bold ${severityBadge(item.severity)}`}>
                        {item.severity}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-1 text-[10px]">
                      <span className="font-bold">Score: {item.trust_score}/100</span>
                      <span>·</span>
                      <span className={item.review_status === "resolved" ? "text-[#244B34] font-bold" : "text-[#7A2E1D] font-bold"}>
                        {item.review_status.toUpperCase()}
                      </span>
                    </div>
                    <div className="text-[11px] text-black/75 mt-1 truncate">{item.caller_note}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 50/50 Reviewer Decision Workspace */}
          {selected && (
            <div className="lg:col-span-2 bg-white border border-black/10 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-2.5">
                <div>
                  <div className="font-bold text-sm">
                    {selected.applicant_name} · Trust Score {selected.trust_score}/100 ({selected.verdict})
                  </div>
                  <div className="text-[10px] text-black/60">
                    Rules {selected.rules_version} · ID: {selected.applicant_id.slice(0, 8)}
                  </div>
                </div>
                <span className={`px-2 py-0.5 border border-black/10 text-[10px] font-bold ${severityBadge(selected.severity)}`}>
                  {selected.severity} PRIORITY
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                {/* Left 50%: Uploaded Document with Disputed OCR Box */}
                <div className="bg-[#FAF8F4] border border-black/10 p-2">
                  {selected.disputed_image_path ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/preprocessor/image?file=${encodeURIComponent(selected.disputed_image_path)}`}
                      alt="Disputed document"
                      className="w-full max-h-[48vh] object-contain border border-black/15"
                    />
                  ) : (
                    <div className="p-8 text-center text-black/60">
                      No document image linked (missing document or unreadable upload).
                    </div>
                  )}
                </div>

                {/* Right 50%: Comparison + Reviewer Decision Controls */}
                <div className="space-y-3">
                  {selected.disputed_field && (
                    <div className="bg-[#FEF2F2] border-2 border-[#DC2626] p-3 space-y-1.5">
                      <div className="font-bold text-[#7A2E1D] flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        Disputed: {selected.disputed_field}
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div className="bg-white border border-black/10 p-2">
                          <div className="text-[10px] uppercase text-black/60">Entered in Form</div>
                          <div className="font-bold text-sm">{selected.entered_value ?? "—"}</div>
                        </div>
                        <div className="bg-[#FFC20E] border border-black/10 p-2">
                          <div className="text-[10px] uppercase text-black/75">Uploaded Doc (OCR)</div>
                          <div className="font-bold text-sm">{selected.uploaded_value ?? "—"}</div>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="bg-[#FAF8F4] border border-black/10 p-2.5 space-y-1">
                    <div className="font-bold text-[10px] uppercase text-black/65">Flagged Reasons</div>
                    {selected.reasons.map((r, idx) => (
                      <div key={idx} className="text-[11px]">• {r}</div>
                    ))}
                  </div>

                  {selected.decision_record && (
                    <div className="bg-[#ECF3EE] border border-black/10 p-2.5 text-[#244B34]">
                      <div className="font-bold">
                        Resolved: {selected.decision_record.decision.replace("_", " ").toUpperCase()}
                      </div>
                      <div className="text-[10px]">
                        By {selected.decision_record.reviewer_id} · {selected.decision_record.reason}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2 pt-1">
                    <input
                      type="text"
                      value={reviewerId}
                      onChange={(e) => setReviewerId(e.target.value)}
                      placeholder="Reviewer name / ID"
                      className="w-full border border-black/10 px-2.5 py-1.5 bg-white text-xs"
                    />
                    <textarea
                      rows={2}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Enter review reason (e.g., Confirmed 73 from marksheet scan)..."
                      className="w-full border border-black/10 px-2.5 py-1.5 bg-white text-xs"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => submitDecision("accept_entered")}
                        className="px-2.5 py-2 bg-[#16A34A] text-white border border-black/10 font-bold cursor-pointer hover:opacity-90 disabled:opacity-50"
                      >
                        Accept Entered Value
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => submitDecision("accept_uploaded")}
                        className="px-2.5 py-2 bg-[#FFC20E] text-black border border-black/10 font-bold cursor-pointer hover:bg-black hover:text-[#FFC20E] disabled:opacity-50"
                      >
                        Accept Uploaded Value
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => submitDecision("reject")}
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-2 bg-[#DC2626] text-white border border-black/10 font-bold cursor-pointer hover:opacity-90 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject App
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
