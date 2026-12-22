import Papa from "papaparse";

export interface ParsedCsvResult {
  headers: string[];
  rows: Record<string, string>[];
  parseErrors: string[];
}

/**
 * Parses a Google Forms response CSV string safely using PapaParse.
 * Handles BOM, uneven/extra columns, empty lines, and arbitrary column ordering.
 */
export function parseGoogleFormsCsv(csvText: string): ParsedCsvResult {
  const cleaned = csvText.replace(/^\uFEFF/, "");
  if (!cleaned.trim()) {
    return { headers: [], rows: [], parseErrors: ["Uploaded CSV file is empty."] };
  }

  const result = Papa.parse<Record<string, string>>(cleaned, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (header) => header.trim(),
    transform: (value) => (typeof value === "string" ? value.trim() : ""),
  });

  const headers = (result.meta.fields ?? []).filter((h) => h.length > 0);
  if (headers.length === 0) {
    return { headers: [], rows: [], parseErrors: ["No valid CSV column headers were detected."] };
  }

  const parseErrors = result.errors
    .filter((e) => e.code !== "TooManyFields" && e.code !== "TooFewFields")
    .map((e) => `Row ${e.row ?? "?"}: ${e.message}`);

  const rows = result.data.filter((row) =>
    Object.values(row).some((val) => typeof val === "string" && val.trim().length > 0)
  );

  return { headers, rows, parseErrors };
}
