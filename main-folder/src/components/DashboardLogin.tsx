"use client";

import Image from "next/image";
import { useState } from "react";
import { AlertCircle, Eye, EyeOff, Lock, Mail } from "lucide-react";

export default function DashboardLogin({
  loading,
  error,
  onSubmit,
  volunteer = false,
}: {
  volunteer?: boolean;
  loading: boolean;
  error: string;
  onSubmit: (email: string, password: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="admin min-h-dvh bg-[#FDFCF9] text-[#24211D] grid grid-cols-1 lg:grid-cols-[2fr_3fr]">
      {/* Left 40% — Sunlit Maatram Yellow panel with soft aura & quiet hills */}
      <aside
        className="relative overflow-hidden flex flex-col items-center justify-center gap-7 px-8 py-14 lg:py-16 text-center"
        style={{
          background:
            "linear-gradient(160deg, #FFD34D 0%, #FFC20E 60%, #F2B200 100%)",
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_46%,rgba(255,250,232,0.52)_0%,rgba(255,250,232,0)_44%)]"
        />

        <div className="relative z-10 flex flex-col items-center gap-7">
          <div className="rounded-full bg-white/25 p-2 ring-1 ring-white/50">
            <div className="rounded-full bg-[#FFC20E] ring-2 ring-white/90">
              <Image
                src="/maatram-logo-round.png"
                alt="Maatram Foundation logo"
                width={224}
                height={224}
                priority
                className="size-36 sm:size-44 lg:size-48 xl:size-56 rounded-full object-cover"
              />
            </div>
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#24211D]">
            Maatram Admissions
          </h1>
        </div>

        {/* Whisper-subtle rolling hill & botanical stems along bottom edge */}
        <svg
          aria-hidden="true"
          viewBox="0 0 600 120"
          preserveAspectRatio="xMidYMax slice"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-24 sm:h-28 w-full"
        >
          <path
            d="M0 96 Q150 62 320 86 T600 72 L600 120 L0 120 Z"
            fill="#8F6E00"
            fillOpacity="0.10"
          />
          <path
            d="M0 106 Q190 78 390 98 T600 88 L600 120 L0 120 Z"
            fill="#6E5708"
            fillOpacity="0.12"
          />
          {/* Minimal botanical stems */}
          <g stroke="#5F4C08" strokeOpacity="0.22" strokeWidth="1.6" strokeLinecap="round" fill="none">
            <path d="M96 112 C95 92 92 78 88 64" />
            <path d="M93 90 C84 86 79 80 77 73" />
            <path d="M94 84 C102 79 107 74 109 68" />
            <path d="M132 114 C133 98 136 86 140 76" />
            <path d="M134 96 C142 93 147 88 149 83" />
            <path d="M472 112 C471 90 468 74 464 60" />
            <path d="M469 88 C460 83 455 77 453 71" />
            <path d="M470 82 C478 78 483 72 485 66" />
            <path d="M512 114 C514 99 517 88 520 79" />
            <path d="M515 98 C507 94 503 89 501 84" />
          </g>
          <g fill="#FFF6D6" fillOpacity="0.45">
            <circle cx="88" cy="62" r="4" />
            <circle cx="140" cy="74" r="3" />
            <circle cx="464" cy="58" r="4.2" />
            <circle cx="520" cy="77" r="2.8" />
          </g>
        </svg>
      </aside>

      {/* Right 60% — Calm warm paper panel with soft cream form card */}
      <main className="flex items-center justify-center bg-[#FDFCF9] px-6 py-12 sm:px-12">
        <form
          method="post"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit(email.trim(), password);
          }}
          className="w-full max-w-[380px] rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] p-7 sm:p-8 space-y-5"
        >
          {volunteer && <h2 className="font-serif text-2xl font-semibold">Tele-verification volunteer</h2>}
          <div className="space-y-1.5">
            <label
              htmlFor="login-email"
              className="block text-sm font-medium text-[#5C564E]"
            >
              Email
            </label>
            <div className="flex items-center rounded-[12px] border border-[rgba(38,33,27,0.12)] bg-white focus-within:border-[#2C4768] focus-within:ring-2 focus-within:ring-[#2C4768]/20 motion-safe:transition-colors">
              <Mail
                size={16}
                aria-hidden="true"
                className="ml-3.5 shrink-0 text-[#6B655D]"
              />
              <input
                id="login-email"
                name="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                placeholder="name@maatram.org"
                className="w-full min-w-0 bg-transparent px-3 py-2.5 text-sm text-[#24211D] placeholder:text-[#6B655D] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-[#5C564E]"
            >
              Password
            </label>
            <div className="flex items-center rounded-[12px] border border-[rgba(38,33,27,0.12)] bg-white focus-within:border-[#2C4768] focus-within:ring-2 focus-within:ring-[#2C4768]/20 motion-safe:transition-colors">
              <Lock
                size={16}
                aria-hidden="true"
                className="ml-3.5 shrink-0 text-[#6B655D]"
              />
              <input
                id="login-password"
                name="password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="Enter password"
                className="w-full min-w-0 bg-transparent px-3 py-2.5 text-sm text-[#24211D] placeholder:text-[#6B655D] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="mr-1.5 grid size-8 shrink-0 place-items-center rounded-lg text-[#5C564E] hover:bg-[#F7F4EE] hover:text-[#24211D] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2C4768] cursor-pointer motion-safe:transition-colors"
              >
                {showPassword ? (
                  <EyeOff size={16} aria-hidden="true" />
                ) : (
                  <Eye size={16} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-[#DCB5A9] bg-[#F7ECE9] px-3 py-2.5 text-xs font-medium text-[#7A2E1D]"
            >
              <AlertCircle size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-[12px] bg-[#FFC20E] px-4 py-2.5 text-sm font-semibold text-[#24211D] hover:bg-[#EAB000] disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C4768] cursor-pointer motion-safe:transition-colors"
          >
            {loading ? "Signing in…" : "Log in"}
          </button>
        </form>
      </main>
    </div>
  );
}
