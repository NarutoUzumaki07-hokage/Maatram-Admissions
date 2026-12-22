"use client";

export function StudentAvatar({
  gender,
  className = "h-16 w-14",
}: {
  gender: "boy" | "girl" | "neutral";
  className?: string;
}) {
  if (gender === "boy") {
    return (
      <svg
        viewBox="0 0 64 72"
        aria-hidden="true"
        className={className}
      >
        <circle cx="32" cy="30" r="24" fill="#FFFFFF" opacity="0.55" />
        {/* Shoulders / collar */}
        <path
          d="M12 68 C12 52, 22 46, 32 46 C42 46, 52 52, 52 68 Z"
          fill="#5B86B8"
        />
        <path d="M27 46 L32 54 L37 46 Z" fill="#FFFFFF" opacity="0.85" />
        {/* Neck */}
        <rect x="28" y="39" width="8" height="9" rx="4" fill="#E8C29F" />
        {/* Head */}
        <circle cx="32" cy="28" r="14" fill="#F2D1B3" />
        {/* Hair */}
        <path
          d="M18 26 C18 14, 26 11, 33 11 C41 11, 46 16, 46 25 C43 20, 38 18, 32 19 C26 19, 21 21, 18 26 Z"
          fill="#2C4768"
        />
        {/* Ears */}
        <circle cx="18" cy="29" r="2.6" fill="#E8C29F" />
        <circle cx="46" cy="29" r="2.6" fill="#E8C29F" />
        {/* Calm eyes & smile */}
        <circle cx="27" cy="29" r="1.6" fill="#24211D" />
        <circle cx="37" cy="29" r="1.6" fill="#24211D" />
        <path
          d="M27.5 34.5 Q32 38 36.5 34.5"
          fill="none"
          stroke="#7A4F3A"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="23.5" cy="32.5" r="2" fill="#E89A8C" opacity="0.35" />
        <circle cx="40.5" cy="32.5" r="2" fill="#E89A8C" opacity="0.35" />
      </svg>
    );
  }

  if (gender === "girl") {
    return (
      <svg
        viewBox="0 0 64 72"
        aria-hidden="true"
        className={className}
      >
        <circle cx="32" cy="30" r="24" fill="#FFFFFF" opacity="0.58" />
        {/* Hair back */}
        <path
          d="M14 34 C14 14, 24 9, 32 9 C40 9, 50 14, 50 34 C50 45, 45 50, 41 51 L23 51 C19 50, 14 45, 14 34 Z"
          fill="#5C2D47"
        />
        {/* Shoulders / collar */}
        <path
          d="M12 68 C12 52, 22 46, 32 46 C42 46, 52 52, 52 68 Z"
          fill="#C96C94"
        />
        <path d="M26 47 Q32 52 38 47" fill="none" stroke="#FFFFFF" strokeWidth="2" opacity="0.85" />
        {/* Neck */}
        <rect x="28" y="39" width="8" height="9" rx="4" fill="#E8C29F" />
        {/* Head */}
        <circle cx="32" cy="28" r="13.5" fill="#F2D1B3" />
        {/* Bangs / parting */}
        <path
          d="M18.5 25 C21 15, 29 12, 34 13 C41 14, 44.5 19, 45.5 25 C41 21, 35 19, 29 20 C24 20.5, 20.5 22.5, 18.5 25 Z"
          fill="#5C2D47"
        />
        {/* Small flower hair clip */}
        <circle cx="42.5" cy="19.5" r="2.6" fill="#FFC20E" />
        {/* Calm eyes & smile */}
        <circle cx="27" cy="29.5" r="1.6" fill="#24211D" />
        <circle cx="37" cy="29.5" r="1.6" fill="#24211D" />
        <path
          d="M27.5 34.5 Q32 38 36.5 34.5"
          fill="none"
          stroke="#7A4F3A"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="23.5" cy="32.5" r="2.2" fill="#E68AA8" opacity="0.4" />
        <circle cx="40.5" cy="32.5" r="2.2" fill="#E68AA8" opacity="0.4" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 64 72" aria-hidden="true" className={className}>
      <circle cx="32" cy="30" r="24" fill="#FFFFFF" opacity="0.55" />
      <path d="M12 68 C12 52, 22 46, 32 46 C42 46, 52 52, 52 68 Z" fill="#8C8376" />
      <rect x="28" y="39" width="8" height="9" rx="4" fill="#E8C29F" />
      <circle cx="32" cy="28" r="13.5" fill="#F2D1B3" />
      <circle cx="27" cy="29" r="1.5" fill="#24211D" />
      <circle cx="37" cy="29" r="1.5" fill="#24211D" />
      <path d="M28 34.5 Q32 37.5 36 34.5" fill="none" stroke="#7A4F3A" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
