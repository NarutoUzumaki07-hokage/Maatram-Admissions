# Maatram Admissions — Design System (`design.md`)

> **Design Language:** *Nature Distilled + E-Ink / Paper Flat Minimalism* (synthesized via `/ui-ux-pro-max`)  
> Warm matte paper canvases, `1px` hairline borders, zero heavy drop shadows, editorial `Lora` serif headings paired with `Geist` UI sans, and muted watercolor pastel tiles anchored by Maatram Yellow (`#FFC20E`).

---

## 1. Color Tokens

### Paper Surfaces & Ink
| Token | Value | Usage |
| :--- | :--- | :--- |
| `--background` | `#FAF8F4` | Warm matte paper canvas |
| `--surface` | `#FFFFFF` | Primary inputs, tables, reading panes |
| `--surface-paper` | `#F5F2EB` | Sidebar rail, table headers, quiet chrome |
| `--surface-subtle` | `#F3EFE9` | Recessed controls, hover states |
| `--border-hairline` | `rgba(38, 33, 27, 0.09)` | Default `1px` border |
| `--border-strong` | `rgba(38, 33, 27, 0.20)` | Hover / active border |
| `--foreground` | `#24211D` | Primary ink |
| `--ink-secondary` | `#5C564E` | Secondary labels & metadata |
| `--ink-muted` | `#6B655D` | Captions & placeholders (≥ 4.5:1 on white/paper) |

### Maatram Sun & Pastel Semantic Families
| Family | Meaning | Base | Liquid-Fill Band | Border | Ink |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Maatram Sun** | Login 40% panel, primary CTAs | `#FFC20E` | `#EAB000` (hover) | — | `#24211D` |
| **Honey** | Pending / active nav | `#FAF4DF` | `#F3E2A6` | `#E5CD84` | `#4A3500` |
| **Mist Sky** | Processing / queued / fetch | `#EEF2F7` | `#CFDCEF` | `#B9CAE1` | `#2C4768` |
| **Dusk Lavender** | OCR / tele-verification | `#F0EEF8` | `#D1CCE8` | `#BCB5DA` | `#433A6E` |
| **Soft Sage** | Approved / verified | `#ECF3EE` | `#C6DACB` | `#B2CCB9` | `#244B34` |
| **Warm Clay** | Rejected / flagged / mismatch | `#F7ECE9` | `#E8C9BF` | `#DCB5A9` | `#7A2E1D` |
| **Warm Sand** | Neutral / missing | `#F3EFE9` | `#E2D9CC` | `#D2C7B7` | `#53473A` |

---

## 2. Typography (`next/font/google`)

- **Headings / Editorial:** `Lora` (`--font-lora`, serif) — used for `Maatram Admissions`, page titles, section headers, and applicant names in inspection dialogs.
- **UI & Body:** `Geist` (`--font-geist-sans`) — labels, buttons, inputs, table rows.
- **Numbers & IDs:** `Geist Mono` (`--font-geist-mono`, `tabular-nums`) — `#id`, marks, scores, register numbers.

---

## 3. Component Patterns

### 3.1 Login (`DashboardLogin.tsx`) — Strict 40 / 60 Split
- **Left 40%:** Flat matte `#FFC20E` panel with only the large circular Maatram logo (`/maatram-logo-round.png`, thin white ring) and **`Maatram Admissions`** in `Lora` serif below it.
- **Right 60%:** Breathable warm paper canvas (`#FAF8F4`) with a flat borderless form column containing only **Email**, **Password** (with show/hide toggle), inline Warm Clay error alert on failure, and flat `#FFC20E` **Log in** button.

### 3.2 Pastel Flat Tiles with Liquid Fill (`.student`)
- Pure matte pastel base (`border: 1px`, `border-radius: 18px`, zero shadow).
- Bottom fill band (`--fill` height) reflects document completion (`availableDocs / expectedDocs`).
- Top-left circular SVG progress ring (`.ring-badge`) + quiet count; top-right circular arrow button (`.open-record`).

### 3.3 Shell, Navigation & Modals
- Matte sidebar (`#F5F2EB`, `1px` right border), translucent flat bottom dock (`.dock`), `Lora` titles, `1px`-bordered reading panes.
- Minimal 4-dot horizontal stage strip (`.stage-dots`) in the dashboard toolbar.

---

## 4. Accessibility & Motion
- **Flat depth:** No heavy shadows; state changes use tint, border, and fill-height shifts (`150–200ms ease-out`).
- **Reduced motion:** All transitions gated under `@media (prefers-reduced-motion: no-preference)`.
- **Focus:** Visible `2px` `#2C4768` outline on keyboard navigation; `cursor-pointer` on all interactive controls; `lucide-react` SVGs only.
