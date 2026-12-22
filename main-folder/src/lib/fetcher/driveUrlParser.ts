const URL_DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{10,80}$/;
const BARE_DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{25,80}$/;

/**
 * Extracts a Google Drive file ID from common Google Forms / Drive link formats:
 * - https://drive.google.com/open?id=FILE_ID
 * - https://drive.google.com/file/d/FILE_ID/view?usp=sharing
 * - https://drive.google.com/uc?id=FILE_ID&export=download
 * - bare FILE_ID (25+ chars)
 * Returns null if the reference is empty or not a valid Drive file reference.
 */
export function extractDriveFileId(reference: string | null | undefined): string | null {
  if (!reference) return null;
  const trimmed = reference.trim();
  if (!trimmed) return null;

  if (BARE_DRIVE_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();
    if (!host.endsWith("google.com")) return null;

    const idParam = url.searchParams.get("id");
    if (idParam && URL_DRIVE_ID_REGEX.test(idParam)) {
      return idParam;
    }

    const fileMatch = url.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,80})/);
    if (fileMatch?.[1]) return fileMatch[1];

    const dMatch = url.pathname.match(/\/d\/([a-zA-Z0-9_-]{10,80})/);
    if (dMatch?.[1]) return dMatch[1];
  } catch {
    return null;
  }

  return null;
}
