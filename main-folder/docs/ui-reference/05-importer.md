# CSV Importer

[Reference index](README.md) · [Shared layout](01-shell.md) · [Card catalogue](18-cards.md)

## Route and layout

`/importer` → CSV Importer. Subtitle explains parse, map and validate. Use [AppShell](01-shell.md) and one white 2px-bordered panel with a 4px hard shadow, 24px padding and 20px vertical gaps.

1. Stack the title and sample action until 640px, then align them at opposite ends. Put “Step 1 — Upload Google Forms CSV” in bold 16px above 12px mono guidance on file size, column order and masking. Use a warm white Test with Sample CSV button, 2px shadow, yellow hover. Close this row with 16px bottom inset and a 2px black divider.
2. A dashed black file label occupies the full width with 32px padding. Center a 40px FileSpreadsheet icon, bold 14px prompt and subdued 12px helper. It opens a hidden native file input accepting `.csv,text/csv`. No drop handler exists. Choosing a file clears the error, replaces the prompt with filename and shows KB to one decimal.
3. Place any error below the selector in a blush box with red edge and AlertCircle. Right-align the yellow Upload button “Parse & Preview Records →”. Use 20×10px padding, 3px hard shadow, black hover. Disabled at 50% opacity if no file or busy. Replace the icon with a spinning Loader2 and label “Parsing & Validating...” while submitting.

## Transitions

Test with Sample CSV sets the provided sample file and immediately submits it. Ordinary selection waits for the submit click. Reject non-CSV extensions case-insensitively, zero length and over 5 × 1024² bytes in that order. Post multipart `file` to `/api/importer/preview`. Failure leaves the selected file in place. Store the complete success JSON as `maatram_importer_preview` in sessionStorage, then navigate to [Preview](06-preview.md). The sample content is intentionally omitted from the reference appendix.

## Visual reference

### CSV Importer

![CSV Importer](screens/importer.png)

## Source details

[app/importer/page.tsx · lines 1–126](../../src/app/importer/page.tsx#L1-L126)

<details>
<summary>Show original markup and behavior</summary>

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import AppShell from "@/components/AppShell";
import { Upload, FileSpreadsheet, AlertCircle, Loader2 } from "lucide-react";

// Sample CSV body omitted. See the source file for the bundled test data.



export default function ImporterUploadPage() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitFile(targetFile: File) {
    setError(null);
    if (!targetFile.name.toLowerCase().endsWith(".csv")) {
      setError("Only .csv files exported from Google Forms / Google Sheets are allowed.");
      return;
    }
    if (targetFile.size === 0) {
      setError("The selected CSV file is empty.");
      return;
    }
    if (targetFile.size > 5 * 1024 * 1024) {
      setError("File exceeds the 5 MB upload limit.");
      return;
    }

    setLoading(true);
    try {
      const fd = new FormData();
      fd.append("file", targetFile);
      const res = await fetch("/api/importer/preview", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to parse CSV file.");
        return;
      }

      sessionStorage.setItem("maatram_importer_preview", JSON.stringify(data));
      router.push("/importer/preview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error while uploading CSV.");
    } finally {
      setLoading(false);
    }
  }

  function handleLoadSampleCsv() {
    const sampleFile = new File([SAMPLE_CSV], "sample_google_forms_export.csv", { type: "text/csv" });
    setFile(sampleFile);
    submitFile(sampleFile);
  }

  return (
    <AppShell
      title="CSV Importer"
      subtitle="Upload a Google Forms response CSV export to parse, map, and validate before importing"
    >
      <div className="bg-white border-2 border-black rounded-[2px] shadow-[4px_4px_0_#000] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b-2 border-black">
          <div>
            <h2 className="font-bold text-base">Step 1 — Upload Google Forms CSV</h2>
            <p className="text-xs font-mono text-black/65 mt-0.5">
              Max 5 MB · Column-order independent · Aadhaar masked before storage
            </p>
          </div>

          <button
            type="button"
            onClick={handleLoadSampleCsv}
            disabled={loading}
            className="px-3 py-1.5 bg-[#FAF9F6] border-2 border-black rounded-[2px] shadow-[2px_2px_0_#000] text-xs font-mono font-bold hover:bg-[#FFE600] cursor-pointer disabled:opacity-50"
          >
            Test with Sample CSV
          </button>
        </div>

        <label className="block border-2 border-dashed border-black bg-[#FAF9F6] hover:bg-[#FFFDF2] rounded-[2px] p-8 text-center cursor-pointer transition-colors">
          <input
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const selected = e.target.files?.[0] ?? null;
              setFile(selected);
              setError(null);
            }}
          />
          <FileSpreadsheet className="w-10 h-10 mx-auto mb-2" />
          <div className="font-bold text-sm">
            {file ? file.name : "Click to select a Google Forms CSV file"}
          </div>
          <div className="text-xs font-mono text-black/60 mt-1">
            {file
              ? `${(file.size / 1024).toFixed(1)} KB selected`
              : "Supports arbitrary column order and extra columns"}
          </div>
        </label>

        {error && (
          <div className="bg-[#FFE9E5] border-2 border-[#DC2626] p-3 rounded-[2px] flex items-center gap-2 text-xs font-mono text-[#991B1B]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={!file || loading}
            onClick={() => file && submitFile(file)}
            className="inline-flex items-center gap-2 bg-[#FFE600] text-black border-2 border-black rounded-[2px] shadow-[3px_3px_0_#000] px-5 py-2.5 text-xs font-mono font-bold hover:bg-black hover:text-[#FFE600] cursor-pointer disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {loading ? "Parsing & Validating..." : "Parse & Preview Records →"}
          </button>
        </div>
      </div>
    </AppShell>
  );
}
```

</details>
