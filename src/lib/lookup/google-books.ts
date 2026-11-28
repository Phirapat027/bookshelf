export interface GoogleBooksResult {
  found: boolean;
  isbn: string;
  title: string | null;
  authors: string[];
  publisher: string | null;
  publishedDate: string | null;
  description: string | null;
  categories: string[];
  coverUrl: string | null;
  coverSource: "google_books";
  /** Real store/preview links from saleInfo/infoLink — never fabricated. */
  sources: { label: string; url: string }[];
  priceThb: number | null;
}

const API = "https://www.googleapis.com/books/v1/volumes";

function stripHtml(s: string): string {
  return s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

/** Upgrade Google Books thumbnail to https + larger zoom. */
function upgradeCoverUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.replace(/^http:/, "https:"));
    if (u.hostname !== "books.google.com" && !u.hostname.endsWith("google.com"))
      return null;
    u.searchParams.set("zoom", "3");
    u.searchParams.delete("edge");
    return u.toString();
  } catch {
    return null;
  }
}

export async function lookupGoogleBooks(
  isbn: string,
  apiKey?: string,
): Promise<GoogleBooksResult | null> {
  const key = apiKey ? `&key=${encodeURIComponent(apiKey)}` : "";
  const url = `${API}?q=isbn:${encodeURIComponent(isbn)}&maxResults=1${key}`;

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10_000);
  let data: {
    items?: {
      volumeInfo?: Record<string, unknown> & {
        title?: string;
        authors?: string[];
        publisher?: string;
        publishedDate?: string;
        description?: string;
        categories?: string[];
        imageLinks?: { thumbnail?: string; smallThumbnail?: string };
        previewLink?: string;
        infoLink?: string;
        canonicalVolumeLink?: string;
      };
      saleInfo?: {
        retailPrice?: { amount?: number; currencyCode?: string };
        buyLink?: string;
        rentalLink?: string;
      };
    }[];
  };
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    data = await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }

  const item = data.items?.[0];
  const vi = item?.volumeInfo;
  if (!vi?.title) return null;

  const sources: { label: string; url: string }[] = [];
  const sale = item?.saleInfo;
  if (sale?.buyLink) sources.push({ label: "ซื้อที่ Google Play", url: sale.buyLink });
  if (sale?.rentalLink)
    sources.push({ label: "เช่าอ่านที่ Google Play", url: sale.rentalLink });
  if (vi.previewLink)
    sources.push({ label: "ดูตัวอย่างบน Google Books", url: vi.previewLink });
  if (vi.infoLink) sources.push({ label: "รายละเอียด Google Books", url: vi.infoLink });

  // Only trust THB retail price — UI displays prices in บาท.
  let priceThb: number | null = null;
  const rp = sale?.retailPrice;
  if (rp?.amount != null && rp.currencyCode === "THB") {
    priceThb = rp.amount;
  }

  return {
    found: true,
    isbn,
    title: vi.title,
    authors: vi.authors ?? [],
    publisher: vi.publisher ?? null,
    publishedDate: vi.publishedDate ?? null,
    description: vi.description ? stripHtml(vi.description) : null,
    categories: vi.categories ?? [],
    coverUrl:
      upgradeCoverUrl(vi.imageLinks?.thumbnail) ??
      upgradeCoverUrl(vi.imageLinks?.smallThumbnail),
    coverSource: "google_books",
    sources,
    priceThb,
  };
}
