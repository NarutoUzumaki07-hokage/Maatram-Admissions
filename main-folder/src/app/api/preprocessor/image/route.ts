import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { getPreprocessorOutputDir } from "@/lib/preprocessor/preprocessorService";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rel = searchParams.get("file");
  if (!rel) {
    return NextResponse.json({ error: "Missing file parameter." }, { status: 400 });
  }

  const outputDir = getPreprocessorOutputDir();
  const resolved = path.resolve(outputDir, rel);
  // Prevent path traversal outside preprocessed output directory
  if (!resolved.startsWith(outputDir + path.sep) || !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return NextResponse.json({ error: "Preprocessed image not found." }, { status: 404 });
  }

  const bytes = fs.readFileSync(resolved);
  return new NextResponse(bytes, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "no-store",
    },
  });
}
