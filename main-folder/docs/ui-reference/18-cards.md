# Card, badge and table reference

[Reference index](README.md) · [Shared layout](01-shell.md) · [Card catalogue](18-cards.md)

## Shared measurements

All measurements assume a 16px root and Tailwind 4 defaults. In these guides two padding values mean horizontal × vertical. Body #FAF9F6, white panels, black rules, yellow #FFE600. Standard panels use 2px outlines and corners with zero-blur black shadows offset equally right and down. Typical shadows are 2px for small actions, 3px for filters and secondary cards, 4px for large panels and 6px for popup frames. Preserve local exceptions in the [résumé](15-resume-cards.md).

Default table recipe is a clipped border/shadow container, inner horizontal scroller and full width left-aligned collapsed table. Use a warm 10px uppercase heading row with 1.5px black bottom line, 12px mono text and 12px inset cells, translucent 1.5px row dividers and #FFFDF2 hover. The table rows are flat. Tables have no universal paging or sort widget.

## Section badges shared by preview and applicant rows

Use a group of seven compact black-edged S1…S7 chips. Add a title tooltip with the full section name and filled/total. Complete is #16A34A with white text, partial #FFE600 with black text, missing #DC2626 with white text. Classify zero as missing, all as complete, otherwise partial. A value is filled when defined, non-null and nonblank after trimming. Numeric zero counts.

| Chip | Counted values |
|---|---|
| S1 / 6 | Name, birth date, gender, mobile, email, masked Aadhaar |
| S2 / 3 | Father, mother, annual income |
| S3 / 3 | District, PIN, first available permanent address, communication address or street as one slot |
| S4 / 4 | Class 10 board, register number, total, percentage |
| S5 / 5 | Class 12 board, register number, total, percentage and presence of any subjects |
| S6 / 1 | Stream |
| S7 / 5 | Count attached entries capped at five |

Missing-file warnings are a separate category-presence check. In order use `10th_marksheet`, `12th_marksheet`, `income_certificate`, `aadhaar_card`, `community_certificate`. A duplicate attachment could raise the S7 count and still leave a category absent. The left résumé tiles deliberately use another order.

## Component inventory

| Pattern | Owning guide and variants |
|---|---|
| Brand tile, exact-route link, page title | [Shell](01-shell.md) |
| Applicant count, imported rows, latest status, quick action, recent row | [Dashboard](02-dashboard.md) |
| Pipeline counters, trust strip, manual review alert, stage row and page tabs | [Tracking](03-tracking.md) · [Viewer](04-tracking-popup.md) |
| File selector, sample action, file error, upload progress | [Importer](05-importer.md) |
| Five filter buttons, commit strip, report card, row, reasons, classification chips | [Preview](06-preview.md) · [History](07-import-history.md) |
| Seven section cards, certificate cards and quality checklist | [General](08-inspector.md) · [Quality popup](11-certificate.md) |
| Detection chips, key fields, verdict band, summary, match pills and comparison cards | [OCR](09-quality.md) · [Match](10-match.md) |
| Trust score, four filters, stream search, student rows and demographic/status cells | [Applicants](12-applicants.md) · [District](13-districts.md) |
| Document pills, status strip, identity, issues, comparison, family, OCR findings | [Résumé](14-resume.md) · [Left panel](15-resume-cards.md) |
| Profile status, five metrics, retrieval badges, history log | [Fetcher](16-fetcher.md) · [History](16b-fetch-history.md) |
| Counts, queue rows, priority, image, dispute, resolution and decision actions | [Review](17-review.md) |

Use the source extracts for exact padding, colors, icons, conditional labels, disabled conditions and wrapper nesting. The reference defines most of these inline rather than as reusable primitives.

## Source details

[lib/importer/validator.ts · lines 355–430](../../src/lib/importer/validator.ts#L355-L430)

<details>
<summary>Show original markup and behavior</summary>

```ts
export interface ApplicantSectionSummary {
  section: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  shortLabel: string;
  title: string;
  status: "complete" | "partial" | "missing";
  filledCount: number;
  totalCount: number;
}

function countFilled(values: Array<unknown>): number {
  return values.filter((v) => v !== null && v !== undefined && String(v).trim() !== "").length;
}

function toSectionStatus(filled: number, total: number): "complete" | "partial" | "missing" {
  if (filled === 0) return "missing";
  if (filled >= total) return "complete";
  return "partial";
}

/**
 * Evaluates completeness across all 7 Google Form sections for an applicant record.
 */
export function getApplicantSectionStatus(mapped: MappedApplicant): ApplicantSectionSummary[] {
  const s1Vals = [
    mapped.personal.full_name,
    mapped.personal.dob,
    mapped.personal.gender,
    mapped.personal.mobile,
    mapped.personal.email,
    mapped.personal.aadhaar_masked,
  ];
  const s2Vals = [
    mapped.parents.father_name,
    mapped.parents.mother_name,
    mapped.parents.annual_family_income,
  ];
  const s3Vals = [
    mapped.address.district,
    mapped.address.pincode,
    mapped.address.permanent_address || mapped.address.communication_address || mapped.address.door_street,
  ];
  const s4Vals = [
    mapped.academic_10th.board,
    mapped.academic_10th.register_number,
    mapped.academic_10th.total_marks,
    mapped.academic_10th.percentage,
  ];
  const s5Vals = [
    mapped.academic_12th.board,
    mapped.academic_12th.register_number,
    mapped.academic_12th.total_marks,
    mapped.academic_12th.percentage,
    mapped.academic_12th.subjects.length > 0 ? "yes" : null,
  ];
  const s6Filled = mapped.interested_stream ? 1 : 0;
  const s7Filled = mapped.documents.length;

  const defs: Array<{ section: 1 | 2 | 3 | 4 | 5 | 6 | 7; title: string; filled: number; total: number }> = [
    { section: 1, title: "Personal Information", filled: countFilled(s1Vals), total: s1Vals.length },
    { section: 2, title: "Parent & Family Income", filled: countFilled(s2Vals), total: s2Vals.length },
    { section: 3, title: "Address Information", filled: countFilled(s3Vals), total: s3Vals.length },
    { section: 4, title: "10th Academic Details", filled: countFilled(s4Vals), total: s4Vals.length },
    { section: 5, title: "12th Academic Details", filled: countFilled(s5Vals), total: s5Vals.length },
    { section: 6, title: "Interested Stream", filled: s6Filled, total: 1 },
    { section: 7, title: "Document Uploads", filled: Math.min(s7Filled, 5), total: 5 },
  ];

  return defs.map((d) => ({
    section: d.section,
    shortLabel: `S${d.section}`,
    title: d.title,
    status: toSectionStatus(d.filled, d.total),
    filledCount: d.filled,
    totalCount: d.total,
  }));
}
```

</details>
