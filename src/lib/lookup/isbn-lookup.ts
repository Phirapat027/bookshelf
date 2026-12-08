import { z } from "zod";
import { isValidIsbn, isbn10To13, normalizeIsbn } from "@/lib/isbn";
import { lookupGoogleBooks } from "@/lib/lookup/google-books";
import { lookupOpenLibrary } from "@/lib/lookup/open-library";
import { validateAndAnalyzeCover, type CoverInfo } from "@/lib/lookup/cover";
import { isbnLookupSchema } from "@/lib/validation";

export interface LookupResponse {
  found: boolean;
  message?: string;
  book?: {
    isbn: string;
    title: string;
    author: string | null;
    publisher: string | null;
    year: number | null;
    synopsis: string | null;
    category: string | null;
    format: "print";
    price: number | null;
    cover_url: string | null;
    cover_width: number | null;
    cover_height: number | null;
    cover_source: "google_books" | "open_library" | null;
    dominant_color: string | null;
    text_color: string | null;
    sources: { label: string; url: string | null }[];
  };
}

function extractYear(date: string | null): number | null {
  if (!date) return null;
  const m = date.match(/(\d{4})/);
  if (!m) return null;
  const y = Number(m[1]);
  return y >= 1000 && y <= 2100 ? y : null;
}

/**
 * Full ISBN lookup: metadata from Google Books first, then Open Library,
 * cover verified + analyzed. Never fabricates data — missing fields stay null.
 */
export async function lookupByIsbn(rawIsbn: string): Promise<LookupResponse> {
  const parsed = isbnLookupSchema.safeParse({ isbn: rawIsbn });
  if (!parsed.success || !isValidIsbn(parsed.data.isbn)) {
    return { found: false, message: "ISBN ไม่ถูกต้อง (ต้องเป็น ISBN-10 หรือ ISBN-13 ที่ check digit ผ่าน)" };
  }

  // Prefer ISBN-13 for cover URLs.
  const clean = normalizeIsbn(parsed.data.isbn);
  const isbn13 = /^\d{13}$/.test(clean) ? clean : isbn10To13(clean) ?? clean;

  const gb = await lookupGoogleBooks(isbn13, process.env.GOOGLE_BOOKS_API_KEY);
  const ol = gb ? null : await lookupOpenLibrary(isbn13);
  const meta = gb ?? ol;

  if (!meta) {
    return {
      found: false,
      message: "ไม่พบหนังสือที่มี ISBN นี้ใน Google Books หรือ Open Library",
    };
  }

  // Resolve cover: try the API-provided URL first, then Open Library covers
  // as a fallback when the primary source had none.
  let cover: CoverInfo | null = null;
  const candidates: string[] = [];
  if (meta.coverUrl) candidates.push(meta.coverUrl);
  if (meta.coverSource === "google_books") {
    candidates.push(
      `https://covers.openlibrary.org/b/isbn/${isbn13}-L.jpg?default=false`,
    );
  }
  for (const c of candidates) {
    cover = await validateAndAnalyzeCover(c);
    if (cover) break;
  }

  const author = meta.authors.length ? meta.authors.join(", ") : null;
  const category = meta.categories[0] ?? null;

  return {
    found: true,
    book: {
      isbn: isbn13,
      title: meta.title!,
      author,
      publisher: meta.publisher,
      year: extractYear(meta.publishedDate),
      synopsis: meta.description,
      category,
      format: "print", // APIs don't distinguish ebook/print — default per spec
      price: meta.priceThb,
      cover_url: cover?.url ?? null,
      cover_width: cover?.width ?? null,
      cover_height: cover?.height ?? null,
      cover_source: cover ? meta.coverSource : null,
      dominant_color: cover?.dominantColor ?? null,
      text_color: cover?.textColor ?? null,
      sources: meta.sources,
    },
  };
}
