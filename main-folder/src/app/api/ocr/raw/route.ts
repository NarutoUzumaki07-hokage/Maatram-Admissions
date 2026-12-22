import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { getOcrOutputDir } from "@/lib/ocr/ocrService";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rel = searchParams.get("file");
  if (!rel) {
    return NextResponse.json({ error: "Missing file parameter." }, { status: 400 });
  }

  const outputDir = getOcrOutputDir();
  const resolved = path.resolve(outputDir, rel);
  if (!resolved.startsWith(outputDir + path.sep) || !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return NextResponse.json({ error: "Raw OCR JSON not found." }, { status: 404 });
  }

  const raw = JSON.parse(fs.readFileSync(resolved, "utf8"));
  return NextResponse.json(raw);
}
