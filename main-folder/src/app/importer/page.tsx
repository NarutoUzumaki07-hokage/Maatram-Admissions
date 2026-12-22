"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import AppShell from "@/components/AppShell";
import { Upload, FileSpreadsheet, AlertCircle, Loader2 } from "lucide-react";

const SAMPLE_CSV = `Timestamp,Full Name,Date of Birth,Gender,Mobile Number,Email Address,Aadhaar Number,Father's Name,Annual Family Income,District,Pincode,10th Board,10th Register Number,10th Total Marks,10th Maximum Marks,10th Percentage,12th Board,12th Register Number,Subject 1 Name,Subject 1 Marks,Subject 2 Name,Subject 2 Marks,Subject 3 Name,Subject 3 Marks,Subject 4 Name,Subject 4 Marks,Subject 5 Name,Subject 5 Marks,Subject 6 Name,Subject 6 Marks,12th Total Marks,12th Maximum Marks,12th Percentage,Interested Stream,10th Marksheet,12th Marksheet,Family Income Certificate,Aadhaar Card,Community Certificate
2026-11-25 10:15:00,Kavya Ramesh,2008-05-14,Female,9876543210,kavya.ramesh@example.test,123456789012,Ramesh K,72000,Chennai,600001,TN State Board,10TN20240011,445,500,89,TN State Board,12TN20260011,Tamil,88,English,85,Maths,94,Physics,90,Chemistry,87,Computer Science,92,536,600,89.3,Engineering,https://drive.google.com/open?id=demo10th,https://drive.google.com/open?id=demo12th,https://drive.google.com/open?id=demoInc,https://drive.google.com/open?id=demoAadhaar,https://drive.google.com/open?id=demoComm
2026-11-25 10:20:00,Arjun S,2008-08-02,Male,12345,bad-email,,Suresh S,65000,Madurai,62500,TN State Board,10TN20240012,410,500,82,TN State Board,12TN20260012,Tamil,80,English,78,Maths,85,Physics,79,Chemistry,81,Biology,83,486,600,81,Engineering,,,,,`;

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
      <div className="bg-white border border-black/10 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-black/10">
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
            className="px-3 py-1.5 bg-[#FAF8F4] border border-black/10 rounded-xl text-xs font-mono font-bold hover:bg-[#FFC20E] cursor-pointer disabled:opacity-50"
          >
            Test with Sample CSV
          </button>
        </div>

        <label className="block border-2 border-dashed border-black bg-[#FAF8F4] hover:bg-[#FFFBF0] rounded-xl p-8 text-center cursor-pointer transition-colors">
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
          <div className="bg-[#F7ECE9] border-2 border-[#DC2626] p-3 rounded-xl flex items-center gap-2 text-xs font-mono text-[#7A2E1D]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={!file || loading}
            onClick={() => file && submitFile(file)}
            className="inline-flex items-center gap-2 bg-[#FFC20E] text-black border border-black/10 rounded-xl px-5 py-2.5 text-xs font-mono font-bold hover:bg-black hover:text-[#FFC20E] cursor-pointer disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {loading ? "Parsing & Validating..." : "Parse & Preview Records →"}
          </button>
        </div>
      </div>
    </AppShell>
  );
}
