// Shared cover-URL allowlist — safe to import from client and server code.
// Keep in sync with src/lib/lookup/cover.ts (which adds sharp-based checks).

export const ALLOWED_COVER_HOSTS = new Set([
  "books.google.com",
  "books.google.co.th",
  "covers.openlibrary.org",
]);

export function isAllowedCoverUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && ALLOWED_COVER_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}
