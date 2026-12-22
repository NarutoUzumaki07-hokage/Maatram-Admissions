# District overview and district card

[Reference index](README.md) · [Shared layout](01-shell.md) · [Card catalogue](18-cards.md)

## Entry

Select District-Wise View on [Applicants](12-applicants.md). No route change occurs. The grid appears only while in district mode without a selection. The data already reflects the last search and stream request, even though those controls are hidden here. Loading and empty states occupy the grid area.

## Anatomy of one district button

Use a mono grid, 16px gaps, one column up to 639px, two at 640px and three at 1024px. The unfilled slots remain empty. Each card is one left-aligned button with white fill, 2px black border, 2px radius, 4px shadow and clipped overflow. A 150ms hover raises the whole card by 2px and increases the shadow to 6px.

| Region | Exact construction |
|---|---|
| Yellow header | 16×10px inset, 2px bottom rule. MapPin 16px, 6px gap, bold 14px district. Opposite, black badge with yellow bold 12px “N Total”. |
| Body | 14px padding, 10px vertical spacing, 12px mono base |
| Demographics | Two warm-white, 1px-outline cells with 8px gap and inset. Uppercase muted 10px Male and Female above bold 16px tabular counts. |
| Pipeline | Three equal 1px-bordered cells with 6px gaps and inset. Center bold 10px QUEUED on cream, VERIFIED on mint and REVIEW on blush. |
| Footer | 10px muted bold “Processed: P/T · Click to view applicants →” |

## Reproduce the numbers

Trim district strings, falling back to “Unspecified District”. Keys retain case. Increment total for every applicant. Only normalized M/Male and F/Female contribute to the gender counts. No score report means queued. A report means processed. Verified is exact, every other processed verdict counts as review. Sort descending total then district name using locale comparison.

For the captured Chennai card, two applicants yield 0 male, 2 female, 0 queued, 1 verified, 1 review, processed 2/2. Selecting the card resets the status filter to All and shows the district table. All Districts / Chennai clears the district and restores this grid. The review figure here has a different definition from the Manual Review filter.

## Visual reference

### District overview and district card

![District overview and district card](screens/districts.png)

### District grid at 390px

![District grid at 390px](screens/districts-mobile.png)

### Nested district results

![Nested district results](screens/district-detail.png)

## Source details

[app/applicants/page.tsx · lines 330–391](../../src/app/applicants/page.tsx#L330-L391)

<details>
<summary>Show original markup and behavior</summary>

```tsx
      {showDistrictGrid ? (
        /* Level 1: District Summary Cards */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 font-mono">
          {loading ? (
            <div className="p-6 text-xs text-black/60">Loading districts...</div>
          ) : districtCards.length === 0 ? (
            <div className="col-span-full bg-white border-2 border-black p-8 text-center text-xs text-black/60">
              No districts found. Import applicants first.
            </div>
          ) : (
            districtCards.map((dc) => (
              <button
                key={dc.district}
                type="button"
                onClick={() => {
                  setSelectedDistrict(dc.district);
                  setFilter("all");
                }}
                className="text-left bg-white border-2 border-black rounded-[2px] shadow-[4px_4px_0_#000] hover:-translate-y-0.5 hover:shadow-[6px_6px_0_#000] transition-all duration-150 overflow-hidden cursor-pointer"
              >
                <div className="bg-[#FFE600] border-b-2 border-black px-4 py-2.5 flex items-center justify-between">
                  <span className="font-bold text-sm flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 shrink-0" />
                    {dc.district}
                  </span>
                  <span className="px-2 py-0.5 bg-black text-[#FFE600] text-xs font-bold">
                    {dc.total} Total
                  </span>
                </div>

                <div className="p-3.5 space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-[#FAF9F6] border border-black p-2">
                      <div className="text-[10px] uppercase text-black/60">Male</div>
                      <div className="font-bold text-base tabular-nums">{dc.male}</div>
                    </div>
                    <div className="bg-[#FAF9F6] border border-black p-2">
                      <div className="text-[10px] uppercase text-black/60">Female</div>
                      <div className="font-bold text-base tabular-nums">{dc.female}</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-[10px] font-bold">
                    <div className="bg-[#FFFBEB] border border-black p-1.5 text-center">
                      QUEUED: {dc.queued}
                    </div>
                    <div className="bg-[#DDF5E6] text-[#14532D] border border-black p-1.5 text-center">
                      VERIFIED: {dc.verified}
                    </div>
                    <div className="bg-[#FEE2E2] text-[#991B1B] border border-black p-1.5 text-center">
                      REVIEW: {dc.needs_review}
                    </div>
                  </div>

                  <div className="text-[10px] font-bold text-black/65 pt-0.5">
                    Processed: {dc.processed}/{dc.total} · Click to view applicants →
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
```

</details>

[lib/applicants/districtSummary.ts · lines 1–63](../../src/lib/applicants/districtSummary.ts#L1-L63)

<details>
<summary>Show original markup and behavior</summary>

```ts
import type { ApplicantScoreReport } from "../scorer/scorerService.ts";

export interface DistrictSummaryCard {
  district: string;
  total: number;
  male: number;
  female: number;
  queued: number;
  processed: number;
  verified: number;
  needs_review: number;
}

export interface DistrictApplicantInput {
  id: string;
  gender: string | null;
  district: string | null | undefined;
}

/**
 * Aggregates applicant demographics and pipeline status counts per district.
 */
export function buildDistrictSummaries(
  applicants: DistrictApplicantInput[],
  scoreReports: ApplicantScoreReport[]
): DistrictSummaryCard[] {
  const reportById = new Map(scoreReports.map((r) => [r.applicant_id, r]));
  const map = new Map<string, DistrictSummaryCard>();

  for (const app of applicants) {
    const key = (app.district ?? "").trim() || "Unspecified District";
    let card = map.get(key);
    if (!card) {
      card = {
        district: key,
        total: 0,
        male: 0,
        female: 0,
        queued: 0,
        processed: 0,
        verified: 0,
        needs_review: 0,
      };
      map.set(key, card);
    }

    card.total++;
    const g = (app.gender ?? "").trim().toLowerCase();
    if (g === "male" || g === "m") card.male++;
    else if (g === "female" || g === "f") card.female++;

    const report = reportById.get(app.id);
    if (!report) {
      card.queued++;
    } else {
      card.processed++;
      if (report.verdict === "Verified") card.verified++;
      else card.needs_review++;
    }
  }

  return Array.from(map.values()).sort((a, b) => b.total - a.total || a.district.localeCompare(b.district));
}
```

</details>
