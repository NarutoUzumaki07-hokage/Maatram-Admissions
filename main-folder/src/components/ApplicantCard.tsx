import { useState, type ReactNode } from "react";
import { Check, Copy, MapPin, Phone } from "lucide-react";
import type { Application } from "@/app/dashboard/data";
import { StudentAvatar } from "@/app/tv-admin/StudentAvatar";

export function classifyGender(gender?: string | null): "boy" | "girl" | "neutral" {
  const g = (gender ?? "").trim().toLowerCase();
  if (g === "female" || g === "f" || g === "girl") return "girl";
  if (g === "male" || g === "m" || g === "boy") return "boy";
  return "neutral";
}

export default function ApplicantCard({
  app, status, detail, completed, isSelected, onOpen,
}: {
  app: Pick<Application, "full_name" | "mobile" | "gender" | "district">;
  status: ReactNode;
  detail?: string;
  completed?: boolean;
  isSelected?: boolean;
  onOpen: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const gender = classifyGender(app.gender);
  const isBoy = gender === "boy";
  const isGirl = gender === "girl";

  // Blue for boys, Pink for girls, warm sand fallback
  const cardStyle = isGirl
    ? completed
      ? { background: "linear-gradient(155deg, #FBEFF3 0%, #F1C9D8 100%)", borderColor: "#E4B2C5", color: "#5E1F3A" }
      : { background: "#FCF1F5", borderColor: "#E7C5D3", color: "#5E1F3A" }
    : isBoy
      ? completed
        ? { background: "linear-gradient(155deg, #F2F7FD 0%, #CEDFF2 100%)", borderColor: "#B3C9E3", color: "#1E3A5F" }
        : { background: "#F2F7FD", borderColor: "#C8D8EB", color: "#1E3A5F" }
      : { background: "#F7F4EE", borderColor: "#D8CEBE", color: "#4A3F31" };

  async function copyContact() {
    if (!app.mobile) return;
    try {
      await navigator.clipboard.writeText(app.mobile);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      style={cardStyle}
      className={`group relative overflow-hidden rounded-[20px] border p-4 min-h-[178px] flex flex-col justify-between hover:shadow-md motion-safe:transition-shadow ${isSelected ? "ring-2 ring-[#24211D]/25" : ""}`}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open full details for ${app.full_name || "applicant"}`}
        className="absolute inset-0 z-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#2C4768] rounded-[20px]"
      />
      <div className="relative z-10 flex items-start justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-2">{status}</div>
        <StudentAvatar gender={gender} className="h-14 w-12 shrink-0 -mt-1 -mr-1" />
      </div>
      {/* Bottom full-width content: Name, all 10 phone digits, and district/volunteer */}
      <div className="relative z-10 w-full min-w-0 space-y-1.5 pt-2.5 pointer-events-none">
        <div className="font-serif text-[17px] font-semibold leading-snug line-clamp-2 text-[#24211D]">
          {app.full_name || "Unnamed applicant"}
        </div>
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <Phone size={12} aria-hidden="true" className="shrink-0 opacity-80" />
          <span className="font-mono text-[13px] font-semibold tabular-nums whitespace-nowrap text-[#24211D]">
            {app.mobile || "No contact"}
          </span>
          {app.mobile && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void copyContact();
              }}
              aria-label={`Copy contact number for ${app.full_name || "applicant"}`}
              className="pointer-events-auto grid size-6 shrink-0 place-items-center rounded-full bg-white/70 hover:bg-white cursor-pointer"
            >
              {copied ? (
                <Check size={11} className="text-[#244B34]" />
              ) : (
                <Copy size={11} />
              )}
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-medium opacity-85">
          <span className="inline-flex items-center gap-0.5 min-w-0 truncate max-w-[160px]">
            <MapPin size={11} aria-hidden="true" className="shrink-0" />
            <span className="truncate">{app.district}</span>
          </span>
          {detail && (
            <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-[#24211D]">
              {detail}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
