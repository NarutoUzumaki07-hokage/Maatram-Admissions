import type { Evidence } from "./review";

export interface Draft {
  values: Record<string, string>;
  checked?: string[];
  candidate?: string;
  decision?: "separate" | "duplicate";
  retain?: string;
  conflicts?: Record<string, string>;
}

// Bind private tab drafts to this dashboard, record and evidence revision.
export async function draftStore(code: string, id: string, evidence: Evidence) {
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", bytes.encode(code)), "AES-GCM", false, ["encrypt","decrypt"]);
  const name = "ocr-review:" + id;
  const additionalData = bytes.encode(name + ":" + evidence.version);
  return {
    async read(): Promise<Draft> {
      const saved = sessionStorage.getItem(name);
      if (!saved) return { values: {} };
      const data = Uint8Array.from(atob(saved), c => c.charCodeAt(0));
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: data.slice(0,12), additionalData }, key, data.slice(12));
      return JSON.parse(new TextDecoder().decode(plain));
    },
    async save(draft: Draft) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData }, key, bytes.encode(JSON.stringify(draft)));
      const payload = new Uint8Array(12 + data.byteLength);
      payload.set(iv);
      payload.set(new Uint8Array(data), 12);
      sessionStorage.setItem(name, btoa(Array.from(payload, n => String.fromCharCode(n)).join("")));
    },
  };
}
