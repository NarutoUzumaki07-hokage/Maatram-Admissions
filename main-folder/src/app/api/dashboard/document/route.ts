import fs from "node:fs";
import path from "node:path";
import { checkDashboardReadAuth } from "@/lib/server/adminDb";

function detectMimeType(buf: Buffer): string {
  if (buf.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  return "application/octet-stream";
}

export async function GET(request: Request) {
  const auth = checkDashboardReadAuth(request, { requireExplicitRoleMatch: false });
  if (auth instanceof Response) return auth;

  const { searchParams } = new URL(request.url);
  const applicationId = searchParams.get("applicationId") ?? "";
  const documentId = searchParams.get("documentId") ?? "";
  if (!/^[1-9]\d{0,18}$/.test(applicationId) || !/^[1-9]\d{0,18}$/.test(documentId)) {
    return Response.json({ error: "Invalid applicationId or documentId" }, { status: 400 });
  }

  // ocr-backend lives alongside main-folder in this workspace
  const baseDir = path.resolve(process.cwd(), "..", "ocr-backend", "var", "ocr");
  const docDir = path.resolve(baseDir, applicationId, documentId);
  if (!docDir.startsWith(baseDir + path.sep) || !fs.existsSync(docDir)) {
    return Response.json({ error: "Document file not found" }, { status: 404 });
  }

  const attempts = fs
    .readdirSync(docDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^\d+$/.test(d.name))
    .map((d) => Number(d.name))
    .sort((a, b) => b - a);

  for (const attempt of attempts) {
    const originalPath = path.join(docDir, String(attempt), "original");
    if (fs.existsSync(originalPath) && fs.statSync(originalPath).isFile()) {
      const bytes = fs.readFileSync(originalPath);
      return new Response(bytes, {
        headers: {
          "Content-Type": detectMimeType(bytes),
          "Cache-Control": "private, no-store",
        },
      });
    }
  }

  return Response.json({ error: "Original document file not found" }, { status: 404 });
}
