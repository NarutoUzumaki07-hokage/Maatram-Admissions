# Maatram Admissions — Design System (`design.md`)

> **Design Language:** *Nature Distilled + E-Ink / Paper Flat Minimalism* (synthesized via `/ui-ux-pro-max`)  
> **Living Reference Pages:** `/tv-admin` ([page.tsx](src/app/tv-admin/page.tsx)) and `/test-comp` ([page.tsx](src/app/test-comp/page.tsx))  
> **Shared UI Kit:** `src/components/ui/` (`theme.ts`, `SurfacePanel.tsx`, `PastelTile.tsx`, `VesselGauge.tsx`, `Botanicals.tsx`)

Warm matte paper canvases, cream `SurfacePanel` containers with `1px` hairline borders, zero heavy drop shadows, editorial `Lora` serif headings paired with `Geist` UI sans and `Geist Mono` tabular numerals, and **soft matte watercolor pastel tiles** whose dark family-colored ink gives calm hierarchy — with **Maatram Sun (`#FFC20E`)** reserved for the login hero and one primary CTA per screen.

---

## 1. Color Tokens

### Paper Surfaces, Panels & Ink
| Token / Hex | Usage |
| :--- | :--- |
| `#FDFCF9` (`--background`) | Main matte paper canvas & drawer body |
| `#FAF8F3` | **`SurfacePanel`** container fill, calendar header, drawer header, modal shell |
| `#F8F6F0` (`--surface-paper`) | Sidebar rail, table headers, quiet recessed pills |
| `#F7F4EE` (`--surface-subtle`) | Hover wash, inactive neutral tile, progress track |
| `#FFFFFF` | Inputs, secondary pills, quiet inner cards (`bg-white/75`–`bg-white`) |
| `rgba(38, 33, 27, 0.08–0.09)` | Default `1px` hairline border |
| `rgba(38, 33, 27, 0.14–0.20)` | Hover / active border & input border |
| `#24211D` (`--foreground`) | Primary ink, active dark pill background |
| `#5C564E` (`--ink-secondary`) | Secondary labels, subtitles, phone/location metadata |
| `#6B655D` (`--ink-muted`) | Captions, placeholders, calendar time gutter (≥ 4.5:1) |

### Maatram Sun & Semantic Pastel Families (`src/components/ui/theme.ts`)
Every colored card uses **light pastel base + darker liquid-fill band + matching `1px` border + dark family ink** (never loud dark solid blocks with stark white text).

| Family | Meaning | Base (`bg`) | Fill (`fill`) | Border | Ink (`ink`) | Dot (`dot`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Maatram Sun** | Login 40% panel, single primary CTA per view | `#FFC20E` | `#EAB000` (hover) | — | `#24211D` | `#FFC20E` |
| **Honey** | Pending / active nav / quiet callout | `#FDF7E3` | `#F1DC9E` | `#E5CD84` | `#4F3700` | `#CC9B28` |
| **Sky (Boy)** | Boy applicant cards, processing, calm info | `#F2F7FD` | `#CEDFF2` | `#C8D8EB` | `#1E3A5F` | `#5B92C4` |
| **Rose (Girl)** | Girl applicant cards, personal/care accents | `#FCF1F5` | `#F1C9D8` | `#E7C5D3` | `#5E1F3A` | `#BE6C84` |
| **Lavender** | OCR / tele-verification / schedule slots | `#F3F0FA` | `#D5CCE9` | `#BCB5DA` | `#3A2F63` | `#8474B4` |
| **Sage** | Verified / completed / today indicator | `#EEF7F1` | `#C5DCCB` | `#B2CCB9` | `#1F4430` | `#609571` |
| **Peach / Rust** | Rejected / flagged / warm schedule slot | `#FDF1EB` | `#F3CFC1` | `#E4B6A4` | `#6E2E1C` | `#CF7D63` |
| **Apricot / Ochre** | Neutral warm queue / schedule slot | `#FCEFE4` | `#F4D6BE` | `#E4C1A3` | `#643716` | `#D18D59` |
| **Linen / Sand** | Neutral / unassigned fallback | `#F7F4EE` | `#E2D9C9` | `#D2C7B7` | `#463D31` | `#94846D` |

---

## 2. Typography (`next/font/google`)

- **Editorial Serif (`Lora`, `--font-lora`, `font-serif`):**
  - Page headings, `SurfacePanel` titles (`text-[28px] sm:text-[32px] font-semibold leading-none tracking-tight`), calendar date range (`32–34px`), drawer volunteer name (`24–28px`), drawer section headings (`18–20px`), and **student / volunteer names inside cards**.
- **UI Sans (`Geist`, `--font-geist-sans`):**
  - Navigation, filter tabs, buttons, subtitles, form labels, status badges. Avoid shouting uppercase tracked headings for drawer sections — prefer calm `Lora` titles paired with a quiet count subtitle.
- **Data Mono (`Geist Mono`, `--font-geist-mono`, `font-mono tabular-nums`):**
  - Full 10-digit phone numbers, `#id`, call counts (`0 / 9 calls`), time ranges, scores, percentages, heatmap stats.

---

## 3. Radii, Borders & Elevation

- **Outer containers (`SurfacePanel`, calendar frame, modals):** `rounded-[24px]`, `bg-[#FAF8F3]`, `border border-[rgba(38,33,27,0.08)]`, zero drop shadow.
- **Cards (`PastelTile`, student cards, drawer cards):** `rounded-[18px]`–`rounded-[20px]`, `1px` matching pastel border, zero drop shadow.
- **Calendar slot blocks:** `rounded-[16px]`, `1px` matching pastel border, bottom liquid-fill band indicating `assigned / capacity`.
- **Pills & buttons:** `rounded-full` with hairline border for secondary controls (`bg-white/75`) or dark ink / Maatram Sun for primary emphasis.
- **Inputs & selects:** `rounded-[12px]`, `border border-[rgba(38,33,27,0.12)]`, `bg-[#FDFCF9]` or `#FFFFFF`.

---

## 4. Component Patterns

### 4.1 `SurfacePanel` (Primary Grouping Box)
Used on `/test-comp`, `/tv-admin`, and `/tv-admin/schedule` for every major section:
- Container: `rounded-[24px] border border-[rgba(38,33,27,0.08)] bg-[#FAF8F3] p-5 sm:p-6`.
- Header: `Lora` title (`#24211D`) + muted `tabular-nums` subtitle (`#6B655D`) on the left; pill tab switcher, `< Today >` control, or `BloomProgressStrip` on the right.

### 4.2 Applicant & Queue Cards (`PastelTile` & `/tv-admin` Student Cards)
- Boy applicants use **Sky** (`#F2F7FD` / `#CEDFF2` / `#C8D8EB` / `#1E3A5F`); girl applicants use **Rose** (`#FCF1F5` / `#F1C9D8` / `#E7C5D3` / `#5E1F3A`); fallback uses **Linen**.
- Top row: status/progress badge on the left, `StudentAvatar` (or crisp pastel initial chip in compact rows) tucked top-right.
- Bottom content: **`Lora` name**, full 10-digit `Geist Mono` phone number (`whitespace-nowrap tabular-nums`), `MapPin` district, and optional volunteer pill (`bg-white/80`).
- Partial progress uses a **bottom pastel liquid-fill band** (`tone.fill`), never a loud dark overlay.

### 4.3 Calendar & Schedule Cards (`/tv-admin/schedule`)
- **Frame:** Warm cream `SurfacePanel` (`rounded-[24px]`, `#FAF8F3`) with `1px` warm hairlines (`rgba(38,33,27,0.08)`).
- **Day header:** Small `Geist` weekday (`10px`, `#6B655D`), `Lora` day number (`18px`), today circled in soft botanical sage (`#467355` with white numeral, matching the heatmap), and tiny pastel dots underneath showing scheduled volunteers (inspired by `BloomProgressStrip`).
- **Time gutter:** Quiet `Geist Mono` / `Geist` labels (`9 am – 9 pm` default, auto-expanding only for out-of-range slots).
- **Volunteer slot cards:**
  - Soft watercolor pastel fill (`tone.bg`), matching `1px` pastel border (`tone.border`), and **rich dark family ink (`tone.ink`)** — matching `PastelTile`.
  - **Bottom liquid-fill band** (`tone.fill`) smoothly proportional to `assigned / capacity` so workload is legible at a glance without clutter.
  - Shows `Lora` volunteer name, `Geist Mono` time range, compact boy/girl initials dots at the bottom-left, and a quiet `bg-white/75` mono pill (`assigned/cap`) at the bottom-right.

### 4.4 Right-Side Editorial Drawer (Volunteer Assignment Popup)
- **Keep anchored to the right** (`max-w-[440px]`, warm scrim `bg-[#24211D]/20 backdrop-blur-[2px]`, left hairline border `rgba(38,33,27,0.12)`).
- **Drawer Header (`#FAF8F3`):** Matching volunteer pastel dot/accent pill + `Lora` volunteer name (`text-[26px] font-semibold`) + quiet `Geist Mono` date/time & phone pills + hairline-bordered circular close button (`bg-white/80`).
- **Drawer Body (`#FDFCF9`):**
  - **Capacity card:** Cream inner `SurfacePanel` (`rounded-[20px] bg-[#FAF8F3] border-[rgba(38,33,27,0.08)]`), `Lora` title `Slot capacity`, right-aligned `Geist Mono` pill (`0 / 9 calls`), and a soft rounded progress track filled with the volunteer's `tone.dot` / `tone.ink` (clay `#9E4731` when full).
  - **Section headers:** `Lora` serif headings (`Assigned`, `Unassigned verified`) with a quiet right-aligned `Geist Mono` count pill — **never** generic all-caps SaaS headers like `ASSIGNED (0)`.
  - **Student rows (Assigned & Unassigned):** Styled as **matching boy-blue / girl-pink pastel cards** (`rounded-[18px]`, `1px` pastel border, `StudentAvatar` or soft tinted circle, `Lora` student name, `Geist Mono` full 10-digit phone + `MapPin` district).
  - **Row CTA (`+ Assign`):** Harmonized calm outline pill (`bg-white/80` with family-ink text and pastel border, inverting to family-ink fill on hover) so **Maatram Sun (`#FFC20E`)** stays reserved for the page's primary action rather than repeating down every row.

### 4.5 Form Settings Modal & Public Form
- **Modal:** `SurfacePanel` shell (`rounded-[24px] bg-[#FAF8F3] border-[rgba(38,33,27,0.12)]`), `Lora` title, soft paper inputs (`bg-white`), hairline-divided link box, and one `#FFC20E` `Save changes` button.
- **Public Form:** Same warm `#FDFCF9` paper canvas, `#FAF8F3` card, round Maatram logo, `Lora` heading, `#FFC20E` submit CTA.

### 4.6 Login (`DashboardLogin.tsx`) — Strict 40 / 60 Split
- **Left 40%:** Flat matte `#FFC20E` panel with only the large circular Maatram logo (`/maatram-logo-round.png`, thin white ring) and **`Maatram Admissions`** in `Lora` serif below it.
- **Right 60%:** Breathable warm paper canvas (`#FDFCF9`) with only **Email**, **Password** (show/hide toggle), inline Peach/Clay error alert on failure, and flat `#FFC20E` **Log in** button.

---

## 5. Anti-Patterns (Never Do)
- **No heavy saturated dark solid cards** with stark white text on the calendar or dashboard (breaks the calm watercolor paper feel).
- **No generic plain white SaaS list rows** inside pastel drawers — applicant cards always carry their boy-blue / girl-pink editorial identity.
- **No repeated bright yellow buttons** stacked on every list row — reserve `#FFC20E` for the single primary CTA per view (`Availability Form`, `Save changes`, `Log in`).
- **No all-caps tracked section headers** (`ASSIGNED (0)`) where `Lora` editorial headings belong.
- **No heavy drop shadows, neon glows, emojis as UI icons, or nested `<button>` elements.**

---

## 6. Accessibility & Motion
- **Contrast:** Every pastel card uses dark family ink (`≥ 4.5:1` contrast against both `bg` and `fill`).
- **Focus & cursors:** Visible `2px` `#2C4768` outline on `:focus-visible`; `cursor-pointer` on all interactive controls; `lucide-react` SVGs only.
- **Motion:** State transitions (`150–200ms`) gated under `motion-safe:` / `@media (prefers-reduced-motion: no-preference)`. No layout-shifting hover scales.
