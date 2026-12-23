"use client";

import Image from "next/image";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Plus, Trash2 } from "lucide-react";

interface PublicForm {
  title: string;
  description: string;
  dateFrom: string;
  dateTo: string;
  isOpen: boolean;
  avgCallMinutes: number;
}

interface SlotDraft {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
}

export default function PublicVolunteerAvailabilityPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FDFCF9] px-4 py-12 text-center text-sm text-[#6B655D]">
          Loading availability form…
        </div>
      }
    >
      <PublicVolunteerAvailabilityForm />
    </Suspense>
  );
}

function PublicVolunteerAvailabilityForm() {
  const { token } = useParams<{ token: string }>();
  const [form, setForm] = useState<PublicForm | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [slots, setSlots] = useState<SlotDraft[]>([
    { id: "row-1", date: "2026-12-22", startTime: "18:00", endTime: "20:00" },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submittedCount, setSubmittedCount] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/public/availability/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as { form?: PublicForm; error?: string } | null;
        if (!active) return;
        if (!res.ok || !body?.form) {
          setLoadError(body?.error ?? "This availability link is invalid or expired.");
        } else {
          setForm(body.form);
          setSlots([{ id: "row-1", date: body.form.dateFrom, startTime: "18:00", endTime: "20:00" }]);
        }
      })
      .catch(() => {
        if (active) setLoadError("Could not load availability form.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  function addSlot(preset?: Partial<SlotDraft>) {
    setSlots((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}-${prev.length}`,
        date: preset?.date ?? form?.dateFrom ?? "2026-12-22",
        startTime: preset?.startTime ?? "10:00",
        endTime: preset?.endTime ?? "12:00",
      },
    ]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError("");
    try {
      const res = await fetch(`/api/public/availability/${encodeURIComponent(token)}/submissions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          slots: slots.map(({ date, startTime, endTime }) => ({ date, startTime, endTime })),
        }),
      });
      const body = (await res.json().catch(() => null)) as { created?: unknown[]; error?: string } | null;
      if (!res.ok) {
        setSubmitError(body?.error ?? "Could not submit availability.");
        return;
      }
      setSubmittedCount(body?.created?.length ?? slots.length);
    } catch {
      setSubmitError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="admin min-h-dvh bg-[#FDFCF9] px-4 py-10 text-[#24211D]">
      <div className="mx-auto max-w-xl space-y-6">
        <header className="flex flex-col items-center gap-3 text-center">
          <div className="rounded-full bg-[#FFC20E] p-0.5 ring-4 ring-white">
            <Image
              src="/maatram-logo-round.png"
              alt="Maatram Foundation"
              width={64}
              height={64}
              priority
              className="size-16 rounded-full object-cover"
            />
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight">
            {form?.title ?? "Volunteer Availability"}
          </h1>
          {form?.description && (
            <p className="max-w-md text-sm text-[#5C564E]">{form.description}</p>
          )}
        </header>

        {loading ? (
          <div className="rounded-[24px] border border-[rgba(38,33,27,0.09)] bg-white p-8 text-center text-sm text-[#6B655D]">
            Loading form…
          </div>
        ) : loadError ? (
          <div className="rounded-[24px] border border-[#DCB5A9] bg-[#F7ECE9] p-6 text-center text-sm font-medium text-[#7A2E1D]">
            {loadError}
          </div>
        ) : !form?.isOpen ? (
          <div className="rounded-[24px] border border-[#E5CD84] bg-[#FAF4DF] p-6 text-center text-sm font-medium text-[#4A3500]">
            This availability form is currently closed. Please contact the Maatram coordinator.
          </div>
        ) : submittedCount !== null ? (
          <div className="rounded-[24px] border border-[#B2CCB9] bg-[#ECF3EE] p-8 text-center space-y-3">
            <CheckCircle2 className="mx-auto size-10 text-[#244B34]" />
            <h2 className="font-serif text-xl font-semibold text-[#244B34]">
              Thank you, {name}!
            </h2>
            <p className="text-sm text-[#244B34]">
              We saved {submittedCount} availability {submittedCount === 1 ? "slot" : "slots"} (IST).
              Our coordinator will assign calls to your schedule.
            </p>
            <button
              type="button"
              onClick={() => setSubmittedCount(null)}
              className="mt-2 rounded-full bg-[#244B34] px-5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Add another slot
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-[24px] border border-[rgba(38,33,27,0.09)] bg-white p-6 space-y-5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5 text-xs font-medium text-[#5C564E]">
                Full name
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Balaji S."
                  className="w-full rounded-[10px] border border-[rgba(38,33,27,0.14)] bg-[#FDFCF9] px-3.5 py-2.5 text-sm text-[#24211D] focus:bg-white"
                />
              </label>
              <label className="block space-y-1.5 text-xs font-medium text-[#5C564E]">
                WhatsApp / Phone
                <input
                  type="tel"
                  inputMode="numeric"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit number"
                  className="w-full rounded-[10px] border border-[rgba(38,33,27,0.14)] bg-[#FDFCF9] px-3.5 py-2.5 text-sm text-[#24211D] focus:bg-white"
                />
              </label>
            </div>

            <label className="block space-y-1.5 text-xs font-medium text-[#5C564E]">
              Email (optional)
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-[10px] border border-[rgba(38,33,27,0.14)] bg-[#FDFCF9] px-3.5 py-2.5 text-sm text-[#24211D] focus:bg-white"
              />
            </label>

            <div className="space-y-3 border-t border-[rgba(38,33,27,0.08)] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#24211D]">
                  Available time slots (IST)
                </span>
                <button
                  type="button"
                  onClick={() => addSlot()}
                  className="inline-flex items-center gap-1 rounded-full bg-[#FAF4DF] border border-[#E5CD84] px-3 py-1 text-xs font-medium text-[#4A3500] hover:bg-[#FFC20E] cursor-pointer"
                >
                  <Plus size={13} />
                  Add slot
                </button>
              </div>

              {slots.map((s) => (
                <div
                  key={s.id}
                  className="grid grid-cols-1 sm:grid-cols-[1.2fr_1fr_1fr_auto] gap-2 items-end rounded-2xl border border-[rgba(38,33,27,0.08)] bg-[#FDFCF9] p-3"
                >
                  <label className="block space-y-1 text-[11px] font-medium text-[#6B655D]">
                    Date
                    <input
                      type="date"
                      required
                      value={s.date}
                      onChange={(e) =>
                        setSlots((prev) =>
                          prev.map((row) => (row.id === s.id ? { ...row, date: e.target.value } : row))
                        )
                      }
                      className="w-full rounded-[8px] border border-[rgba(38,33,27,0.12)] bg-white px-2.5 py-2 text-xs text-[#24211D]"
                    />
                  </label>
                  <label className="block space-y-1 text-[11px] font-medium text-[#6B655D]">
                    Start
                    <input
                      type="time"
                      required
                      value={s.startTime}
                      onChange={(e) =>
                        setSlots((prev) =>
                          prev.map((row) =>
                            row.id === s.id ? { ...row, startTime: e.target.value } : row
                          )
                        )
                      }
                      className="w-full rounded-[8px] border border-[rgba(38,33,27,0.12)] bg-white px-2.5 py-2 text-xs text-[#24211D]"
                    />
                  </label>
                  <label className="block space-y-1 text-[11px] font-medium text-[#6B655D]">
                    End
                    <input
                      type="time"
                      required
                      value={s.endTime}
                      onChange={(e) =>
                        setSlots((prev) =>
                          prev.map((row) =>
                            row.id === s.id ? { ...row, endTime: e.target.value } : row
                          )
                        )
                      }
                      className="w-full rounded-[8px] border border-[rgba(38,33,27,0.12)] bg-white px-2.5 py-2 text-xs text-[#24211D]"
                    />
                  </label>
                  {slots.length > 1 && (
                    <button
                      type="button"
                      aria-label="Remove slot"
                      onClick={() => setSlots((prev) => prev.filter((row) => row.id !== s.id))}
                      className="grid size-9 place-items-center rounded-full text-[#7A2E1D] hover:bg-[#F7ECE9] cursor-pointer"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {submitError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-[#DCB5A9] bg-[#F7ECE9] px-3 py-2.5 text-xs font-medium text-[#7A2E1D]"
              >
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-full bg-[#FFC20E] px-5 py-3 text-sm font-semibold text-[#24211D] hover:bg-[#EAB000] cursor-pointer disabled:opacity-55"
            >
              {submitting ? "Submitting…" : "Submit availability"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
