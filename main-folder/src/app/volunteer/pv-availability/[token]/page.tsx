"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  ListPlus,
  MapPin,
  Plus,
  Trash2,
  UserRound,
} from "lucide-react";
import { PASTEL_PALETTE } from "@/components/ui";
import {
  getFormDateRange,
  type PvAvailabilityEntry,
  type PvFormSection,
  type PvVolunteerForm,
} from "@/lib/pv/volunteerForm";

const PvLocationPicker = dynamic(() => import("@/components/PvLocationPicker"), {
  ssr: false,
  loading: () => (
    <div className="grid h-44 place-items-center rounded-[14px] border border-black/10 bg-[#FAF8F3] text-xs text-[#6B655D]">
      Loading map…
    </div>
  ),
});

function shortDay(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return {
    weekday: dt.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }).toUpperCase(),
    day: d,
    month: dt.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
  };
}

export default function PublicPvVolunteerFormPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#FDFCF9] p-10 text-center text-sm text-[#6B655D]">
          Loading PV volunteer form…
        </div>
      }
    >
      <PvVolunteerFormInner />
    </Suspense>
  );
}

function PvVolunteerFormInner() {
  const { token } = useParams<{ token: string }>();
  const [form, setForm] = useState<Pick<PvVolunteerForm, "slugToken" | "title" | "description" | "dateFrom" | "dateTo" | "isOpen" | "sections"> | null>(null);
  const [districts, setDistricts] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [activeKey, setActiveKey] = useState("personal");

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [district, setDistrict] = useState("");
  const [collegeName, setCollegeName] = useState("");
  const [address, setAddress] = useState("");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [showMap, setShowMap] = useState(false);
  const [availability, setAvailability] = useState<PvAvailabilityEntry[]>([]);
  const [customAnswers, setCustomAnswers] = useState<Record<string, string | boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submittedCount, setSubmittedCount] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/public/pv-form/${encodeURIComponent(token)}`, { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as {
          form?: PvVolunteerForm;
          districts?: string[];
          error?: string;
        } | null;
        if (!res.ok || !body?.form) throw new Error(body?.error ?? "Form link is invalid or expired.");
        setForm(body.form);
        setDistricts(body.districts ?? []);
        if (body.districts?.[0]) setDistrict(body.districts[0]);
        setAvailability([{ date: body.form.dateFrom, mode: "full_day" }]);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setLoadError(err instanceof Error ? err.message : "Could not load form.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token]);

  const dateRange = useMemo(
    () => (form ? getFormDateRange(form.dateFrom, form.dateTo) : []),
    [form],
  );
  const activeSection: PvFormSection | undefined =
    form?.sections.find((s) => s.key === activeKey) ?? form?.sections[0];

  const personalDone = Boolean(
    name.trim() && phone.replace(/\D/g, "").length >= 10 && email.includes("@") && district && collegeName.trim(),
  );

  function addAvailabilityRow(iso?: string) {
    const picked = iso ?? dateRange.find((d) => !availability.some((a) => a.date === d)) ?? form?.dateFrom ?? "";
    if (!picked) return;
    setAvailability((prev) => [...prev, { date: picked, mode: "full_day" }]);
  }

  function toggleGridDay(iso: string) {
    setAvailability((prev) => {
      if (prev.some((a) => a.date === iso)) return prev.filter((a) => a.date !== iso);
      return [...prev, { date: iso, mode: "full_day" }];
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError("");
    try {
      const res = await fetch(`/api/public/pv-form/${encodeURIComponent(token)}/submissions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          phone,
          email,
          district,
          collegeName,
          address,
          latitude: coords?.lat ?? null,
          longitude: coords?.lng ?? null,
          availabilityDays: availability,
          customAnswers,
        }),
      });
      const body = (await res.json().catch(() => null)) as { createdSlots?: number; error?: string } | null;
      if (!res.ok) {
        setSubmitError(body?.error ?? "Could not submit form.");
        return;
      }
      setSubmittedCount(body?.createdSlots ?? availability.length);
    } catch {
      setSubmitError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="admin grid min-h-dvh place-items-center bg-[#FDFCF9] p-4 text-[#24211D]">
      <div className="w-[min(94vw,1040px)] overflow-hidden rounded-[24px] border border-black/10 bg-[#FDFCF9] shadow-sm">
        {/* Mac terminal header */}
        <header className="flex flex-wrap items-center gap-3 border-b border-[#E4DED4] bg-[#FAF8F3] px-5 py-3">
          <span aria-hidden="true" className="hidden gap-1.5 sm:flex">
            <i className="size-3 rounded-full bg-[#E48572]" />
            <i className="size-3 rounded-full bg-[#EDBC51]" />
            <i className="size-3 rounded-full bg-[#7FB293]" />
          </span>
          <Image
            src="/maatram-logo-round.png"
            alt="Maatram Foundation"
            width={32}
            height={32}
            className="size-8 rounded-full object-cover ring-2 ring-[#FFC20E]"
          />
          <div className="mr-auto min-w-0">
            <h1 className="truncate font-serif text-lg font-semibold leading-tight text-[#24211D] sm:text-xl">
              {form?.title ?? "PV Volunteer Availability"}
            </h1>
            {form?.description && (
              <p className="truncate text-[11px] text-[#5C564E]">{form.description}</p>
            )}
          </div>
          {form && (
            <span className="rounded-full border border-black/10 bg-white px-2.5 py-1 font-mono text-[10.5px] text-[#5C564E] tabular-nums">
              {form.dateFrom} → {form.dateTo}
            </span>
          )}
        </header>

        {loading ? (
          <p role="status" className="p-10 text-center text-sm text-[#6B655D]">
            Loading volunteer form…
          </p>
        ) : loadError ? (
          <p role="alert" className="m-6 rounded-[16px] border border-[#E4B6A4] bg-[#FDF1EB] p-6 text-center text-sm text-[#6E2E1C]">
            {loadError}
          </p>
        ) : !form?.isOpen ? (
          <p className="m-6 rounded-[16px] border border-[#E5CD84] bg-[#FDF7E3] p-6 text-center text-sm text-[#4F3700]">
            This volunteer form is currently closed. Please contact the PV coordinator.
          </p>
        ) : submittedCount !== null ? (
          <div className="space-y-3 p-10 text-center">
            <CheckCircle2 className="mx-auto size-11 text-[#244B34]" />
            <h2 className="font-serif text-2xl font-semibold text-[#244B34]">Thank you, {name}!</h2>
            <p className="text-sm text-[#5C564E]">
              Saved {submittedCount} available day{submittedCount === 1 ? "" : "s"} for {district}. The PV coordinator will contact you shortly.
            </p>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)}>
            <div className="grid max-h-[min(68dvh,600px)] grid-cols-1 gap-4 overflow-y-auto p-4 sm:p-5 md:grid-cols-[minmax(0,0.88fr)_minmax(0,1.22fr)]">
              {/* LEFT: Pastel section cards */}
              <div className="grid grid-cols-1 content-start gap-2.5 sm:grid-cols-2 md:grid-cols-1">
                {form.sections.map((sec, idx) => {
                  const p = PASTEL_PALETTE[sec.tone];
                  const selected = activeSection?.key === sec.key;
                  const done =
                    sec.key === "personal"
                      ? personalDone
                      : sec.key === "availability"
                        ? availability.length > 0
                        : sec.fields.every((f) => {
                            if (!f.required) return true;
                            const val = customAnswers[`${sec.key}.${f.key}`];
                            return f.type === "checkbox" ? val === true : Boolean(String(val ?? "").trim());
                          });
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
                        background: done ? `linear-gradient(155deg,${p.bg},${p.fill})` : p.bg,
                        borderColor: p.softRing,
                        color: p.ink,
                      }}
                      className={`flex items-center justify-between gap-3 rounded-[18px] border p-3.5 text-left cursor-pointer hover:ring-2 hover:ring-black/15 ${
                        selected ? "ring-2 ring-[#24211D]/45 ring-offset-1" : ""
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`grid size-8 shrink-0 place-items-center rounded-full font-mono text-xs font-semibold ${
                            done ? "bg-[#244B34] text-white" : "bg-white/85"
                          }`}
                        >
                          {done ? <Check size={14} /> : String(idx + 1).padStart(2, "0")}
                        </span>
                        <div className="min-w-0">
                          <strong className="block truncate font-serif text-[16px] font-semibold leading-tight text-[#24211D]">
                            {sec.title}
                          </strong>
                          <span className="text-[11px] opacity-85">
                            {sec.key === "availability"
                              ? `${availability.length} day${availability.length === 1 ? "" : "s"} selected`
                              : done
                                ? "Complete"
                                : "Fill details"}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Icon size={18} className="opacity-70" strokeWidth={1.5} />
                        <ChevronRight size={14} />
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* RIGHT: Active section fields */}
              <div className="min-w-0 space-y-3 rounded-[20px] border border-[rgba(38,33,27,0.09)] bg-[#FAF8F3] p-4">
                {activeSection?.key === "personal" && (
                  <>
                    <h2 className="font-serif text-lg font-semibold text-[#24211D]">
                      Personal Details
                    </h2>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="space-y-1 text-[11px] font-medium text-[#5C564E]">
                        Full Name *
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="e.g. Karthik S."
                          className="w-full rounded-[10px] border border-black/12 bg-white px-3 py-2 text-xs text-[#24211D]"
                        />
                      </label>
                      <label className="space-y-1 text-[11px] font-medium text-[#5C564E]">
                        Phone Number *
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="10-digit mobile"
                          className="w-full rounded-[10px] border border-black/12 bg-white px-3 py-2 font-mono text-xs text-[#24211D]"
                        />
                      </label>
                      <label className="space-y-1 text-[11px] font-medium text-[#5C564E]">
                        Email Address *
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@college.edu"
                          className="w-full rounded-[10px] border border-black/12 bg-white px-3 py-2 text-xs text-[#24211D]"
                        />
                      </label>
                      <label className="space-y-1 text-[11px] font-medium text-[#5C564E]">
                        District *
                        <select
                          required
                          value={district}
                          onChange={(e) => setDistrict(e.target.value)}
                          className="w-full rounded-[10px] border border-black/12 bg-white px-3 py-2 text-xs text-[#24211D]"
                        >
                          <option value="">Select district</option>
                          {districts.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-1 text-[11px] font-medium text-[#5C564E] sm:col-span-2">
                        College Name *
                        <input
                          type="text"
                          required
                          value={collegeName}
                          onChange={(e) => setCollegeName(e.target.value)}
                          placeholder="e.g. Thiagarajar College of Engineering"
                          className="w-full rounded-[10px] border border-black/12 bg-white px-3 py-2 text-xs text-[#24211D]"
                        />
                      </label>
                      <div className="space-y-1.5 sm:col-span-2">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[11px] font-medium text-[#5C564E]">
                            Area / Locality (Optional)
                          </label>
                          <button
                            type="button"
                            onClick={() => setShowMap((v) => !v)}
                            className="inline-flex items-center gap-1 rounded-full border border-[#72A481] bg-[#EEF7F1] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#1F4430] cursor-pointer"
                          >
                            <MapPin size={11} aria-hidden="true" />
                            {showMap ? "Hide map" : coords ? "Edit map pin" : "Pick on map"}
                          </button>
                        </div>
                        <input
                          type="text"
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder="Landmark, hostel, or locality"
                          className="w-full rounded-[10px] border border-black/12 bg-white px-3 py-2 text-xs text-[#24211D]"
                        />
                        {showMap && (
                          <PvLocationPicker
                            lat={coords?.lat ?? null}
                            lng={coords?.lng ?? null}
                            onPick={setCoords}
                          />
                        )}
                      </div>
                    </div>
                  </>
                )}

                {activeSection?.key === "availability" && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="font-serif text-lg font-semibold text-[#24211D]">
                          Availability
                        </h2>
                        <p className="text-[11px] text-[#6B655D]">
                          Click any day below or use + Add. Defaults to Full day; switch to Custom time if needed.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => addAvailabilityRow()}
                        className="inline-flex items-center gap-1 rounded-full bg-[#24211D] px-3 py-1.5 text-[11px] font-semibold text-[#FFC20E] cursor-pointer"
                      >
                        <Plus size={12} aria-hidden="true" />
                        Add
                      </button>
                    </div>

                    {/* Way 1: Clickable day grid */}
                    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                      {dateRange.map((iso) => {
                        const info = shortDay(iso);
                        const picked = availability.some((a) => a.date === iso);
                        return (
                          <button
                            key={iso}
                            type="button"
                            onClick={() => toggleGridDay(iso)}
                            className={`rounded-[12px] border px-2 py-2 text-center cursor-pointer motion-safe:transition-colors ${
                              picked
                                ? "border-[#72A481] bg-[#EEF7F1] text-[#1F4430]"
                                : "border-black/10 bg-white text-[#5C564E] hover:bg-[#FDF7E3]"
                            }`}
                          >
                            <span className="block text-[9px] font-semibold">{info.weekday}</span>
                            <span className="block font-serif text-sm font-semibold text-[#24211D]">
                              {info.day} {info.month}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Way 2: Editable day + optional time rows */}
                    <div className="space-y-2 border-t border-black/10 pt-2.5">
                      {availability.length === 0 ? (
                        <p className="text-xs text-[#6B655D]">Add at least one available day.</p>
                      ) : (
                        availability.map((row, idx) => (
                          <div
                            key={`${row.date}-${idx}`}
                            className="flex flex-wrap items-center gap-2 rounded-[12px] border border-black/10 bg-white p-2.5 text-xs"
                          >
                            <input
                              type="date"
                              value={row.date}
                              min={form.dateFrom}
                              max={form.dateTo}
                              onChange={(e) =>
                                setAvailability((prev) =>
                                  prev.map((a, i) => (i === idx ? { ...a, date: e.target.value } : a)),
                                )
                              }
                              className="rounded-[8px] border border-black/12 px-2 py-1 font-mono text-[11px]"
                            />
                            <select
                              value={row.mode}
                              onChange={(e) => {
                                const mode = e.target.value === "custom" ? "custom" : "full_day";
                                setAvailability((prev) =>
                                  prev.map((a, i) =>
                                    i === idx
                                      ? mode === "custom"
                                        ? { ...a, mode, startTime: a.startTime ?? "09:00", endTime: a.endTime ?? "13:00" }
                                        : { date: a.date, mode }
                                      : a,
                                  ),
                                );
                              }}
                              className="rounded-[8px] border border-black/12 px-2 py-1 text-[11px]"
                            >
                              <option value="full_day">Full day</option>
                              <option value="custom">Custom time</option>
                            </select>
                            {row.mode === "custom" && (
                              <div className="flex items-center gap-1">
                                <input
                                  type="time"
                                  value={row.startTime ?? "09:00"}
                                  onChange={(e) =>
                                    setAvailability((prev) =>
                                      prev.map((a, i) => (i === idx ? { ...a, startTime: e.target.value } : a)),
                                    )
                                  }
                                  className="rounded-[8px] border border-black/12 px-1.5 py-1 font-mono text-[11px]"
                                />
                                <span>–</span>
                                <input
                                  type="time"
                                  value={row.endTime ?? "13:00"}
                                  onChange={(e) =>
                                    setAvailability((prev) =>
                                      prev.map((a, i) => (i === idx ? { ...a, endTime: e.target.value } : a)),
                                    )
                                  }
                                  className="rounded-[8px] border border-black/12 px-1.5 py-1 font-mono text-[11px]"
                                />
                              </div>
                            )}
                            <button
                              type="button"
                              aria-label="Remove day"
                              onClick={() => setAvailability((prev) => prev.filter((_, i) => i !== idx))}
                              className="ml-auto text-[#6E2E1C] hover:opacity-75 cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </>
                )}

                {activeSection && !activeSection.locked && (
                  <>
                    <h2 className="font-serif text-lg font-semibold text-[#24211D]">
                      {activeSection.title}
                    </h2>
                    <div className="space-y-3">
                      {activeSection.fields.map((f) => {
                        const key = `${activeSection.key}.${f.key}`;
                        const val = customAnswers[key];
                        if (f.type === "checkbox") {
                          return (
                            <label key={key} className="flex items-center gap-2 text-xs text-[#24211D]">
                              <input
                                type="checkbox"
                                checked={val === true}
                                onChange={(e) =>
                                  setCustomAnswers((prev) => ({ ...prev, [key]: e.target.checked }))
                                }
                                className="size-4 accent-[#1F4430]"
                              />
                              <span>
                                {f.label}
                                {f.required ? " *" : ""}
                              </span>
                            </label>
                          );
                        }
                        return (
                          <label key={key} className="block space-y-1 text-[11px] font-medium text-[#5C564E]">
                            {f.label}
                            {f.required ? " *" : ""}
                            {f.type === "textarea" ? (
                              <textarea
                                rows={3}
                                value={String(val ?? "")}
                                onChange={(e) =>
                                  setCustomAnswers((prev) => ({ ...prev, [key]: e.target.value }))
                                }
                                className="w-full rounded-[10px] border border-black/12 bg-white px-3 py-2 text-xs text-[#24211D]"
                              />
                            ) : f.type === "select" ? (
                              <select
                                value={String(val ?? "")}
                                onChange={(e) =>
                                  setCustomAnswers((prev) => ({ ...prev, [key]: e.target.value }))
                                }
                                className="w-full rounded-[10px] border border-black/12 bg-white px-3 py-2 text-xs text-[#24211D]"
                              >
                                <option value="">Select…</option>
                                {(f.options ?? []).map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type={f.type === "phone" ? "tel" : f.type}
                                value={String(val ?? "")}
                                onChange={(e) =>
                                  setCustomAnswers((prev) => ({ ...prev, [key]: e.target.value }))
                                }
                                className="w-full rounded-[10px] border border-black/12 bg-white px-3 py-2 text-xs text-[#24211D]"
                              />
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>

            <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#E4DED4] bg-[#FAF8F3] px-5 py-3">
              <div className="text-xs">
                {submitError ? (
                  <span role="alert" className="font-medium text-[#6E2E1C]">
                    {submitError}
                  </span>
                ) : (
                  <span className="text-[#5C564E]">
                    {availability.length} day{availability.length === 1 ? "" : "s"} selected · IST
                  </span>
                )}
              </div>
              <button
                type="submit"
                disabled={submitting || availability.length === 0}
                className="rounded-full bg-[#FFC20E] px-5 py-2 text-xs font-semibold text-[#24211D] hover:bg-[#EAB000] disabled:opacity-45 cursor-pointer"
              >
                {submitting ? "Submitting…" : "Submit Availability"}
              </button>
            </footer>
          </form>
        )}
      </div>
    </main>
  );
}
