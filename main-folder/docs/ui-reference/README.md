# OCR Validation App · Screen reconstruction guide

This is an inventory of the UI in [first_copy/ocr-validation-app](../../). It records the original application before any Maatram Gate redesign. For future work, keep review queues in the main screen. The previous sidebar and popup proposal is superseded.

**Start with [Applicants](12-applicants.md) → [District cards](13-districts.md) → [Student résumé](14-resume.md) → [Résumé cards](15-resume-cards.md).** For the seven-section popup, go to [General Details](08-inspector.md). The two popups come from different routes.

![Student résumé at laptop size](screens/resume.png)

## Page map

| Route | Guide | What opens from here |
|---|---|---|
| [Root](../../src/app/page.tsx) | [Shared shell, redirect, navigation, typography and spacing](01-shell.md) | Redirect to dashboard |
| `/dashboard` | [Importer Dashboard](02-dashboard.md) | [Tracking and preprocessing](03-tracking.md) → [cleaned pages](04-tracking-popup.md) |
| `/importer` | [CSV Importer](05-importer.md) | Native file picker or sample → preview |
| `/importer/preview` | [Preview, filters and commit report](06-preview.md) | [General Details](08-inspector.md) · [OCR & Quality](09-quality.md) · [Verification & Match](10-match.md) · [nested file check](11-certificate.md) |
| `/importer/history` | [Import History](07-import-history.md) | Read-only audit table |
| `/applicants` | [Normal and nested applicants](12-applicants.md) | [District cards](13-districts.md) · [résumé overlay](14-resume.md) · [five left-panel sections](15-resume-cards.md) |
| `/fetcher` | [Document Fetcher](16-fetcher.md) | Chrome sign-in, retry, history. Direct URL only in the main navigation. |
| `/fetcher/history` | [Fetch attempts](16b-fetch-history.md) | Return to Document Fetcher |
| `/review` | [Manual Review Queue](17-review.md) | In-page exception list, evidence and decisions |

[Card and badge catalogue](18-cards.md) · [Synthetic screen data](19-fixtures.md) · [All 27 captures](screens/)

## How to reconstruct a screen

1. Start with the shell. Use the versions and aliases in [package.json](../../package.json), [Next configuration](../../next.config.ts) and [TypeScript configuration](../../tsconfig.json). No new UI library is required.
2. Follow the route's guide in render order. Each guide describes layout, controls and visible states. The expandable source sections retain the original JSX, classes and conditions. They use paths relative to the original app, with inclusive line ranges. Combine extracts in original line order, including parent wrappers.
3. For the split modules, combine dashboard tracking guides 03 + 04, applicant page 12 + 13 and inspector 08 + 10 + 09 + 08 (general branch) + 11 in line order. Guide 15 is a child of 14. Reuse the original [importer types](../../src/lib/importer/types.ts), [validator](../../src/lib/importer/validator.ts), [condition engine](../../src/lib/ocr/conditionEngine.ts) and [parser](../../src/lib/parser/parserValidator.ts) for calculated UI states.
4. Match the synthetic screenshots before testing empty, loading, missing evidence, network failures and adjacent records. The screen descriptions distinguish rendered behavior from implementation risks. The snapshots document legacy behavior and do not authorize production writes or identity matching by filename.

## Audit boundaries

Reviewed all nine App Router page files, including the redirect, the layout, CSS and six component files. One component file is empty. The four popup frames are the dashboard page viewer, import inspector, its nested quality check and the student résumé. Other result messages appear inline. The OS file picker, external links, Drive login window and framework error pages are outside this app's rendered UI.

Browser captures use an isolated Next.js copy of the UI, local cached Geist fonts, no app API routes, no environment file and intercepted requests for synthetic data. Default viewport 1366 × 768, with full-page captures where noted by image height. Additional examples cover phone-width district views and a tall résumé. These are layout examples. Branches not pictured were reviewed in source. Live imports, external sign-in, OCR processing and database changes were not exercised.
