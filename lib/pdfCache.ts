/**
 * Purpose: a small in-memory cache of the PDFs made for "Show page breaks" (POST /api/pdf?purpose=pageBreaks), so clicking it
 * again for unchanged text does not start LibreOffice again (about 220 MB and 1.5 s per conversion, at most 2 at once). The
 * key is a SHA-256 of the user, the template and the profile data exactly as checked by the server: different text is a
 * different key. Entries expire after `ttlMs` and the oldest go first beyond `max`. Per server process, nothing on disk; a
 * download never uses it (it is always made fresh). Unit-tested in lib/pdfCache.test.ts.
 */
import { createHash } from "node:crypto";
import type { TemplateId } from "./schemas";

export function pdfCacheKey(userId: string, template: TemplateId, data: unknown): string {
  return createHash("sha256").update(JSON.stringify([userId, template, data])).digest("hex");
}

export class PdfCache {
  private readonly entries = new Map<string, { pdf: Uint8Array; at: number }>();

  constructor(
    private readonly max = 20,
    private readonly ttlMs = 10 * 60 * 1000,
    private readonly now: () => number = Date.now,
  ) {}

  get(key: string): Uint8Array | undefined {
    const hit = this.entries.get(key);
    if (!hit) return undefined;
    if (this.now() - hit.at > this.ttlMs) {
      this.entries.delete(key);
      return undefined;
    }
    // most recently used last, so the oldest is first in line to go
    this.entries.delete(key);
    this.entries.set(key, hit);
    return hit.pdf;
  }

  set(key: string, pdf: Uint8Array): void {
    this.entries.delete(key);
    this.entries.set(key, { pdf, at: this.now() });
    while (this.entries.size > this.max) this.entries.delete(this.entries.keys().next().value as string);
  }

  get size(): number {
    return this.entries.size;
  }
}
