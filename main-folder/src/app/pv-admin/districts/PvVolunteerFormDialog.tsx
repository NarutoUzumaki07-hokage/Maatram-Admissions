"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  ListPlus,
  PencilLine,
  Plus,
  RefreshCw,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { PASTEL_PALETTE } from "@/components/ui";
import {
  DEFAULT_PV_VOLUNTEER_FORM,
  PV_SECTION_TONES,
  ensureLockedSections,
  getFormDateRange,
  slugifyKey,
  type PvFormField,
  type PvFormFieldType,
  type PvFormSection,
  type PvVolunteerForm,
} from "@/lib/pv/volunteerForm";

const FIELD_TYPES: Array<{ id: PvFormFieldType; label: string }> = [
  { id: "text", label: "Short text" },
  { id: "textarea", label: "Long text" },
  { id: "phone", label: "Phone" },
  { id: "email", label: "Email" },
  { id: "select", label: "Dropdown" },
  { id: "date", label: "Date" },
  { id: "checkbox", label: "Checkbox" },
];

function shortDateLabel(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return {
    weekday: dt.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }).toUpperCase(),
    day: d,
    month: dt.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
  };
}

export default function PvVolunteerFormDialog({
  accessCode,
  adminEmail,
  onClose,
}: {
  accessCode: string;
  adminEmail: string;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"launcher" | "editor">("launcher");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const [submissionsCount, setSubmissionsCount] = useState(0);
  const [form, setForm] = useState<PvVolunteerForm>(DEFAULT_PV_VOLUNTEER_FORM);
  const [activeKey, setActiveKey] = useState("personal");
  const [previewDays, setPreviewDays] = useState<Record<string, { mode: "full_day" | "custom"; startTime: string; endTime: string }>>({});
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldType, setNewFieldType] = useState<PvFormFieldType>("text");
  const [newFieldOptions, setNewFieldOptions] = useState("");
  const [newFieldRequired, setNewFieldRequired] = useState(false);

  const authHeaders = useMemo(() => {
    const h: Record<string, string> = { Authorization: "Bearer " + accessCode };
    if (adminEmail) h["X-Admin-Email"] = adminEmail;
    return h;
  }, [accessCode, adminEmail]);

  useEffect(() => {
    const node = dialogRef.current;
    if (!node) return;
    if (!node.open) node.showModal();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      node.close();
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/pv/form", { headers: authHeaders, cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as {
          form?: PvVolunteerForm;
          submissionsCount?: number;
          error?: string;
        } | null;
        if (!res.ok || !body?.form) throw new Error(body?.error ?? "Could not load form.");
        setForm({ ...body.form, sections: ensureLockedSections(body.form.sections) });
        setSubmissionsCount(body.submissionsCount ?? 0);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Could not load form.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [authHeaders]);

  const formPath = `/volunteer/pv-availability/${encodeURIComponent(form.slugToken)}`;
  const dateRange = useMemo(
    () => getFormDateRange(form.dateFrom, form.dateTo),
    [form.dateFrom, form.dateTo],
  );
  const activeSection = form.sections.find((s) => s.key === activeKey) ?? form.sections[0];

  async function copyLink() {
    const url = typeof window !== "undefined" ? `${window.location.origin}${formPath}` : formPath;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Could not copy link. Copy it from Open Form.");
    }
  }

  async function saveForm(rotateToken = false) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/pv/form", {
        method: "PATCH",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          description: form.description,
          dateFrom: form.dateFrom,
          dateTo: form.dateTo,
          isOpen: form.isOpen,
          sections: form.sections,
          rotateToken,
        }),
      });
      const body = (await res.json().catch(() => null)) as { form?: PvVolunteerForm; error?: string } | null;
      if (!res.ok || !body?.form) throw new Error(body?.error ?? "Could not save form.");
      setForm({ ...body.form, sections: ensureLockedSections(body.form.sections) });
      setNotice(rotateToken ? "New link generated & saved." : "Form saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save form.");
    } finally {
      setSaving(false);
    }
  }

  function addSection() {
    const idx = form.sections.length;
    const baseKey = `section_${idx + 1}`;
    const uniqueKey = form.sections.some((s) => s.key === baseKey)
      ? `section_${Date.now().toString(36)}`
      : baseKey;
    const next: PvFormSection = {
      key: uniqueKey,
      title: `New Section ${idx - 1}`,
      tone: PV_SECTION_TONES[idx % PV_SECTION_TONES.length],
      fields: [],
    };
    setForm((prev) => ({ ...prev, sections: [...prev.sections, next] }));
    setActiveKey(next.key);
  }

  function updateSectionTitle(key: string, title: string) {
    setForm((prev) => ({
      ...prev,
      sections: prev.sections.map((s) => (s.key === key ? { ...s, title } : s)),
    }));
  }

  function removeSection(key: string) {
    setForm((prev) => ({
      ...prev,
      sections: prev.sections.filter((s) => s.key !== key || s.locked),
    }));
    setActiveKey("personal");
  }

  function addFieldToActive() {
    const label = newFieldLabel.trim();
    if (!label || !activeSection || activeSection.locked) return;
    const rawKey = slugifyKey(label);
    const key = activeSection.fields.some((f) => f.key === rawKey)
      ? `${rawKey}_${activeSection.fields.length + 1}`
      : rawKey;
    const options =
      newFieldType === "select"
        ? newFieldOptions
            .split(",")
            .map((o) => o.trim())
            .filter(Boolean)
        : undefined;
    const field: PvFormField = {
      key,
      label,
      type: newFieldType,
      required: newFieldRequired,
      ...(options && options.length > 0 ? { options } : {}),
    };
    setForm((prev) => ({
      ...prev,
      sections: prev.sections.map((s) =>
        s.key === activeSection.key ? { ...s, fields: [...s.fields, field] } : s,
      ),
    }));
    setNewFieldLabel("");
    setNewFieldOptions("");
    setNewFieldRequired(false);
  }

  function removeField(sectionKey: string, fieldKey: string) {
    setForm((prev) => ({
      ...prev,
      sections: prev.sections.map((s) =>
        s.key === sectionKey ? { ...s, fields: s.fields.filter((f) => f.key !== fieldKey) } : s,
      ),
    }));
  }

  function togglePreviewDay(iso: string) {
    setPreviewDays((prev) => {
      if (prev[iso]) {
        const next = { ...prev };
        delete next[iso];
        return next;
      }
      return { ...prev, [iso]: { mode: "full_day", startTime: "09:00", endTime: "18:00" } };
    });
  }

  const sizeClass =
    mode === "launcher"
      ? "m-auto w-[min(92vw,440px)] overflow-hidden rounded-[22px] border border-black/10 bg-[#FDFCF9] text-[#24211D] backdrop:bg-[#24211D]/30 backdrop:backdrop-blur-sm"
      : "m-auto h-[min(78dvh,720px)] w-[min(92vw,1040px)] overflow-hidden rounded-[24px] border border-black/10 bg-[#FDFCF9] text-[#24211D] backdrop:bg-[#24211D]/30 backdrop:backdrop-blur-sm";

  return (
    <dialog
      ref={dialogRef}
      aria-label="PV Volunteer Form"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={sizeClass}
    >
      <div className={mode === "editor" ? "flex h-full flex-col" : "flex flex-col"}>
        {/* Mac terminal header */}
        <header className="flex shrink-0 items-center gap-3 border-b border-[#E4DED4] bg-[#FAF8F3] px-4 py-2.5">
          <span aria-hidden="true" className="flex shrink-0 gap-1.5">
            <i className="size-3 rounded-full bg-[#E48572]" />
            <i className="size-3 rounded-full bg-[#EDBC51]" />
            <i className="size-3 rounded-full bg-[#7FB293]" />
          </span>
          <div className="mr-auto min-w-0">
            <h2 className="truncate font-serif text-lg font-semibold leading-tight text-[#24211D]">
              {mode === "launcher" ? "Volunteer Form" : `Edit · ${form.title || "PV Form"}`}
            </h2>
          </div>
          {mode === "editor" && (
            <button
              type="button"
              onClick={() => setMode("launcher")}
              className="rounded-full border border-black/10 bg-white px-2.5 py-1 text-[11px] font-medium text-[#5C564E] hover:bg-[#F7F4EE] cursor-pointer"
            >
              Back
            </button>
          )}
          <button
            type="button"
            aria-label="Close volunteer form popup"
            onClick={onClose}
            className="grid size-8 shrink-0 place-items-center rounded-full border border-black/10 bg-white hover:bg-[#F7F4EE] cursor-pointer"
          >
            <X size={15} />
          </button>
        </header>

        {loading ? (
          <p role="status" className="p-6 text-center text-xs text-[#6B655D]">
            Loading volunteer form…
          </p>
        ) : mode === "launcher" ? (
          <div className="space-y-4 p-5">
            <div className="space-y-1.5 rounded-[16px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <strong className="truncate font-serif text-base font-semibold text-[#24211D]">
                  {form.title}
                </strong>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    form.isOpen ? "bg-[#EEF7F1] text-[#1F4430]" : "bg-[#FDF1EB] text-[#6E2E1C]"
                  }`}
                >
                  {form.isOpen ? "Open" : "Closed"}
                </span>
              </div>
              <p className="font-mono text-[11px] text-[#5C564E] tabular-nums">
                {form.dateFrom} → {form.dateTo} · {submissionsCount} response{submissionsCount === 1 ? "" : "s"}
              </p>
              <p className="truncate rounded-[10px] border border-black/10 bg-white px-2.5 py-1.5 font-mono text-[10.5px] text-[#5C564E]">
                {formPath}
              </p>
            </div>

            {error && (
              <p role="alert" className="rounded-[12px] bg-[#FDF1EB] px-3 py-2 text-xs text-[#6E2E1C]">
                {error}
              </p>
            )}

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setNotice("");
                  setMode("editor");
                }}
                className="flex flex-col items-center gap-1.5 rounded-[16px] border border-[#E5CD84] bg-[#FDF7E3] px-2 py-3 text-xs font-semibold text-[#4F3700] hover:bg-[#FFC20E]/45 cursor-pointer"
              >
                <PencilLine size={16} aria-hidden="true" />
                Edit Form
              </button>
              <button
                type="button"
                onClick={() => void copyLink()}
                className="flex flex-col items-center gap-1.5 rounded-[16px] border border-[rgba(38,33,27,0.12)] bg-white px-2 py-3 text-xs font-semibold text-[#24211D] hover:bg-[#F7F4EE] cursor-pointer"
              >
                {copied ? <Check size={16} className="text-[#1F4430]" /> : <Copy size={16} aria-hidden="true" />}
                {copied ? "Copied!" : "Copy Link"}
              </button>
              <Link
                href={formPath}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center gap-1.5 rounded-[16px] border border-[#72A481] bg-[#EEF7F1] px-2 py-3 text-xs font-semibold text-[#1F4430] hover:bg-[#DCEEE2]"
              >
                <ExternalLink size={16} aria-hidden="true" />
                Open Form
              </Link>
            </div>
          </div>
        ) : (
          /* 60–70% Mac-terminal 2-column split inspired by TV Volunteer InterviewDialog */
          <>
            <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 md:grid-cols-[minmax(0,0.92fr)_minmax(0,1.18fr)]">
              {/* LEFT: Pastel section cards */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
                  {form.sections.map((sec, idx) => {
                    const p = PASTEL_PALETTE[sec.tone];
                    const selected = activeSection?.key === sec.key;
                    const Icon =
                      sec.key === "personal"
                        ? UserRound
                        : sec.key === "availability"
                          ? CalendarDays
                          : ListPlus;
                    return (
                      <button
                        key={sec.key}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setActiveKey(sec.key)}
                        style={{
                          background: selected ? `linear-gradient(155deg,${p.bg},${p.fill})` : p.bg,
                          borderColor: p.softRing,
                          color: p.ink,
                        }}
                        className={`flex min-h-[108px] flex-col justify-between gap-2 rounded-[18px] border p-3.5 text-left cursor-pointer hover:ring-2 hover:ring-black/15 ${
                          selected ? "ring-2 ring-[#24211D]/45 ring-offset-1" : ""
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="grid size-7 place-items-center rounded-full bg-white/85 font-mono text-[11px] font-semibold">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          <Icon size={20} className="opacity-75" strokeWidth={1.5} />
                        </div>
                        <div className="flex items-end justify-between gap-1">
                          <div className="min-w-0">
                            <strong className="block truncate font-serif text-[15px] font-semibold leading-tight text-[#24211D]">
                              {sec.title}
                            </strong>
                            <span className="block text-[10.5px] opacity-85">
                              {sec.key === "availability"
                                ? `${dateRange.length} day window`
                                : `${sec.fields.length} field${sec.fields.length === 1 ? "" : "s"}`}
                            </span>
                          </div>
                          <ChevronRight size={14} className="shrink-0" />
                        </div>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={addSection}
                  className="flex w-full items-center justify-center gap-1.5 rounded-[16px] border border-dashed border-[rgba(38,33,27,0.22)] bg-[#FAF8F3] px-3 py-2.5 text-xs font-semibold text-[#24211D] hover:bg-[#FDF7E3] cursor-pointer"
                >
                  <Plus size={14} aria-hidden="true" />
                  Add Section
                </button>
              </div>

              {/* RIGHT: Active section editor / preview */}
              <div className="min-w-0 space-y-3 rounded-[20px] border border-[rgba(38,33,27,0.09)] bg-[#FAF8F3] p-4">
                {activeSection?.key === "personal" && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-serif text-lg font-semibold text-[#24211D]">
                        01 · Personal Details &amp; Settings
                      </h3>
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#24211D]">
                        <input
                          type="checkbox"
                          checked={form.isOpen}
                          onChange={(e) => setForm({ ...form, isOpen: e.target.checked })}
                          className="size-3.5 accent-[#1F4430]"
                        />
                        Form open
                      </label>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <label className="space-y-1 text-[11px] font-medium text-[#5C564E] sm:col-span-2">
                        Form Title
                        <input
                          type="text"
                          value={form.title}
                          onChange={(e) => setForm({ ...form, title: e.target.value })}
                          className="w-full rounded-[10px] border border-black/12 bg-white px-3 py-1.5 text-xs text-[#24211D]"
                        />
                      </label>
                      <label className="space-y-1 text-[11px] font-medium text-[#5C564E] sm:col-span-2">
                        Description
                        <textarea
                          rows={2}
                          value={form.description}
                          onChange={(e) => setForm({ ...form, description: e.target.value })}
                          className="w-full rounded-[10px] border border-black/12 bg-white px-3 py-1.5 text-xs text-[#24211D]"
                        />
                      </label>
                      <label className="space-y-1 text-[11px] font-medium text-[#5C564E]">
                        Start Date
                        <input
                          type="date"
                          value={form.dateFrom}
                          onChange={(e) => setForm({ ...form, dateFrom: e.target.value })}
                          className="w-full rounded-[10px] border border-black/12 bg-white px-3 py-1.5 font-mono text-xs text-[#24211D]"
                        />
                      </label>
                      <label className="space-y-1 text-[11px] font-medium text-[#5C564E]">
                        End Date
                        <input
                          type="date"
                          value={form.dateTo}
                          onChange={(e) => setForm({ ...form, dateTo: e.target.value })}
                          className="w-full rounded-[10px] border border-black/12 bg-white px-3 py-1.5 font-mono text-xs text-[#24211D]"
                        />
                      </label>
                    </div>

                    <div className="space-y-1.5 border-t border-black/10 pt-2.5">
                      <span className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#6B655D]">
                        Core Volunteer Fields (locked)
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {activeSection.fields.map((f) => (
                          <span
                            key={f.key}
                            className="rounded-full border border-[#C8D8EB] bg-[#EEF5FC] px-2.5 py-0.5 text-[11px] font-medium text-[#1E3E5E]"
                          >
                            {f.label}
                            {f.required ? " *" : ""}
                          </span>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {activeSection?.key === "availability" && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-serif text-lg font-semibold text-[#24211D]">
                          02 · Availability Preview
                        </h3>
                        <p className="text-[11px] text-[#6B655D]">
                          Day-based with optional time window. Volunteers click a day or use + Add.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const nextFree = dateRange.find((d) => !previewDays[d]) ?? form.dateFrom;
                          togglePreviewDay(nextFree);
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-[#24211D] px-3 py-1 text-[11px] font-semibold text-[#FFC20E] cursor-pointer"
                      >
                        <Plus size={12} aria-hidden="true" />
                        Add
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                      {dateRange.slice(0, 12).map((iso) => {
                        const info = shortDateLabel(iso);
                        const picked = Boolean(previewDays[iso]);
                        return (
                          <button
                            key={iso}
                            type="button"
                            onClick={() => togglePreviewDay(iso)}
                            className={`rounded-[12px] border px-2 py-2 text-center cursor-pointer motion-safe:transition-colors ${
                              picked
                                ? "border-[#72A481] bg-[#EEF7F1] text-[#1F4430]"
                                : "border-black/10 bg-white text-[#5C564E] hover:bg-[#FDF7E3]"
                            }`}
                          >
                            <span className="block text-[9px] font-semibold">{info.weekday}</span>
                            <span className="block font-serif text-base font-semibold leading-tight text-[#24211D]">
                              {info.day} {info.month}
                            </span>
                            <span className="block text-[9.5px]">
                              {picked ? "Selected" : "Click to add"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {dateRange.length > 12 && (
                      <p className="text-[10.5px] text-[#6B655D]">
                        +{dateRange.length - 12} more days visible on the live form.
                      </p>
                    )}
                  </>
                )}

                {activeSection && !activeSection.locked && (
                  <>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        aria-label="Section title"
                        value={activeSection.title}
                        onChange={(e) => updateSectionTitle(activeSection.key, e.target.value)}
                        className="flex-1 rounded-[10px] border border-black/12 bg-white px-3 py-1.5 font-serif text-base font-semibold text-[#24211D]"
                      />
                      <button
                        type="button"
                        onClick={() => removeSection(activeSection.key)}
                        aria-label="Delete section"
                        className="grid size-8 place-items-center rounded-full border border-[#E4B6A4] bg-[#FDF1EB] text-[#6E2E1C] cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      {activeSection.fields.length === 0 ? (
                        <p className="rounded-[12px] border border-dashed border-black/15 bg-white/70 p-3 text-center text-xs text-[#6B655D]">
                          No fields yet. Add fields below.
                        </p>
                      ) : (
                        activeSection.fields.map((f) => (
                          <div
                            key={f.key}
                            className="flex items-center justify-between gap-2 rounded-[12px] border border-black/10 bg-white px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <strong className="font-semibold text-[#24211D]">
                                {f.label}
                                {f.required ? " *" : ""}
                              </strong>
                              <span className="ml-2 rounded-full bg-[#F7F4EE] px-2 py-0.5 font-mono text-[10px] text-[#5C564E]">
                                {f.type}
                              </span>
                            </div>
                            <button
                              type="button"
                              aria-label={`Remove field ${f.label}`}
                              onClick={() => removeField(activeSection.key, f.key)}
                              className="text-[#6E2E1C] hover:opacity-75 cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="space-y-2 rounded-[14px] border border-black/10 bg-white p-3">
                      <span className="block text-[11px] font-semibold text-[#24211D]">Add Field</span>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_130px]">
                        <input
                          type="text"
                          value={newFieldLabel}
                          onChange={(e) => setNewFieldLabel(e.target.value)}
                          placeholder="Field label (e.g. Have two-wheeler?)"
                          className="rounded-[10px] border border-black/12 bg-[#FAF8F3] px-2.5 py-1.5 text-xs"
                        />
                        <select
                          value={newFieldType}
                          onChange={(e) => setNewFieldType(e.target.value as PvFormFieldType)}
                          className="rounded-[10px] border border-black/12 bg-[#FAF8F3] px-2 py-1.5 text-xs"
                        >
                          {FIELD_TYPES.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      {newFieldType === "select" && (
                        <input
                          type="text"
                          value={newFieldOptions}
                          onChange={(e) => setNewFieldOptions(e.target.value)}
                          placeholder="Options separated by commas (e.g. Bike, Bus, Walk)"
                          className="w-full rounded-[10px] border border-black/12 bg-[#FAF8F3] px-2.5 py-1.5 text-xs"
                        />
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5C564E]">
                          <input
                            type="checkbox"
                            checked={newFieldRequired}
                            onChange={(e) => setNewFieldRequired(e.target.checked)}
                            className="size-3.5 accent-[#1F4430]"
                          />
                          Required
                        </label>
                        <button
                          type="button"
                          disabled={!newFieldLabel.trim()}
                          onClick={addFieldToActive}
                          className="inline-flex items-center gap-1 rounded-full bg-[#24211D] px-3 py-1 text-[11px] font-semibold text-[#FFC20E] disabled:opacity-40 cursor-pointer"
                        >
                          <Plus size={12} aria-hidden="true" />
                          Add Field
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#E4DED4] bg-[#FAF8F3] px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs">
                {error ? (
                  <span role="alert" className="font-medium text-[#6E2E1C]">
                    {error}
                  </span>
                ) : notice ? (
                  <span className="font-medium text-[#1F4430]">{notice}</span>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void saveForm(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5C564E] hover:text-[#24211D] cursor-pointer"
                  >
                    <RefreshCw size={11} aria-hidden="true" />
                    Rotate link
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className="inline-flex items-center gap-1 rounded-full border border-black/12 bg-white px-3 py-1.5 text-xs font-semibold text-[#24211D] hover:bg-[#F7F4EE] cursor-pointer"
                >
                  {copied ? <Check size={12} className="text-[#1F4430]" /> : <Copy size={12} />}
                  {copied ? "Copied" : "Copy Link"}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveForm(false)}
                  className="rounded-full bg-[#FFC20E] px-4 py-1.5 text-xs font-semibold text-[#24211D] hover:bg-[#EAB000] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "Saving…" : "Save Form"}
                </button>
              </div>
            </footer>
          </>
        )}
      </div>
    </dialog>
  );
}
