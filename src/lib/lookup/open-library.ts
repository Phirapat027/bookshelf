export interface OpenLibraryResult {
  found: boolean;
  isbn: string;
  title: string | null;
  authors: string[];
  publisher: string | null;
  publishedDate: string | null;
  description: string | null;
  categories: string[];
  coverUrl: string | null; // always an openlibrary.org covers URL when present
  coverSource: "open_library";
  sources: { label: string; url: string }[];
  priceThb: number | null;
}

function stripHtml(s: string): string {
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .trim();
}

export async function lookupOpenLibrary(isbn: string): Promise<OpenLibraryResult | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10_000);
  let data: {
    title?: string;
    authors?: { key: string }[];
    publish_date?: string;
    publishers?: string[];
    description?: string | { type: string; value: string };
    subjects?: string[];
    covers?: number[];
    isbn_13?: string[];
    isbn_10?: string[];
  };
  try {
    const res = await fetch(`https://openlibrary.org/isbn/${isbn}.json`, {
      signal: ctrl.signal,
      headers: { "user-agent": "dokyah-book-lookup/1.0 (https://dokyah.local)" },
    });
    if (!res.ok) return null;
    data = await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }

  if (!data.title) return null;

  // Resolve author names (best effort, short timeout each, max 3).
  const authors: string[] = [];
  for (const a of (data.authors ?? []).slice(0, 3)) {
    try {
      const ac = new AbortController();
      const at = setTimeout(() => ac.abort(), 4_000);
      const r = await fetch(`https://openlibrary.org${a.key}.json`, {
        signal: ac.signal,
        headers: { "user-agent": "dokyah-book-lookup/1.0" },
      });
      clearTimeout(at);
      if (r.ok) {
        const ad = await r.json();
        if (ad.name) authors.push(ad.name);
      }
    } catch {
      /* skip author */
    }
  }

  const description =
    typeof data.description === "string"
      ? data.description
      : data.description?.value ?? null;

  const coverId = data.covers?.[0];
  const coverUrl = coverId
    ? `https://covers.openlibrary.org/b/id/${coverId}-L.jpg?default=false`
    : `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`;

  return {
    found: true,
    isbn,
    title: data.title,
    authors,
    publisher: data.publishers?.[0] ?? null,
    publishedDate: data.publish_date ?? null,
    description: description ? stripHtml(description) : null,
    categories: (data.subjects ?? []).slice(0, 3),
    coverUrl,
    coverSource: "open_library",
    sources: [
      {
        label: "รายละเอียด Open Library",
        url: `https://openlibrary.org/isbn/${isbn}`,
      },
    ],
    priceThb: null,
  };
}
