// Server-side book metadata lookup helpers shared by the seed script.
// Used only by scripts/ — never shipped to the browser.

export interface BookCandidate {
  isbn: string;
  title: string;
  authors: string[];
  publisher: string | null;
  publishedDate: string | null;
  description: string | null;
  /** ISO code as reported: 'th'/'tha' = Thai, 'eng' = English, etc. */
  language: string | null;
  source: "google_books" | "open_library";
}

export function isThaiLanguage(lang: string | null | undefined): boolean {
  return lang === "th" || lang === "tha";
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokens(s: string): string[] {
  return norm(s).split(" ").filter((t) => t.length > 1);
}

/**
 * Author check per catalog author string (not the joined list — avoids
 * "John Clear, James Winters" matching "James Clear"):
 * - the expected surname (last token) must appear, and
 * - either all expected tokens appear, or ≥60% for names with 3+ tokens
 *   (tolerates "Yuval Harari" for "Yuval Noah Harari").
 */
export function authorMatches(expected: string, actual: string[]): boolean {
  const exp = tokens(expected);
  if (!exp.length || !actual.length) return false;
  const surname = exp[exp.length - 1];
  return actual.some((a) => {
    const at = norm(a);
    if (!at.includes(surname)) return false;
    const hits = exp.filter((t) => at.includes(t)).length;
    if (exp.length <= 2) return hits === exp.length;
    return hits / exp.length >= 0.6;
  });
}

/** Jaccard similarity over title tokens. */
export function titleSimilarity(expected: string, actual: string): number {
  const exp = new Set(tokens(expected));
  const act = new Set(tokens(actual));
  if (!exp.size || !act.size) return 0;
  let inter = 0;
  for (const t of exp) if (act.has(t)) inter++;
  const union = exp.size + act.size - inter;
  return union ? inter / union : 0;
}

function normPunct(s: string): string {
  return s
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Words that signal a companion/different book, not a subtitle. */
const COMPANION_WORDS = new Set([
  "workbook", "study", "guide", "adaptation", "journal", "notebook",
  "quiz", "activity", "activities", "essay", "letters", "logbook",
  "planner", "companion", "graphic", "novel",
]);

/**
 * Strict title check: the catalog title must begin with the expected title
 * (subtitles allowed) or vice versa, or be near-identical by Jaccard.
 * Rejects different works that merely share keywords
 * ("A Day with the Little Prince" ≠ "The Little Prince",
 *  "Atomic Habits Workbook" ≠ "Atomic Habits").
 */
export function titleMatches(expected: string, actual: string): boolean {
  const e = norm(expected);
  const a = norm(actual);
  if (!e || !a) return false;
  if (titleSimilarity(expected, actual) >= 0.75) return true;

  const ep = normPunct(expected);
  const ap = normPunct(actual);
  const boundary = (long: string, short: string) => {
    if (!long.startsWith(short)) return false;
    const rest = long.slice(short.length).trimStart();
    if (!rest) return true; // exact prefix, nothing follows
    const first = rest[0];
    if (":;(,-–—".includes(first)) return true; // subtitle punctuation
    // Space continuation: allow subtitles but reject companion books.
    const word = rest.split(/\s+/)[0].replace(/[^\p{L}]/gu, "");
    return !COMPANION_WORDS.has(word);
  };
  return boundary(ap, ep) || boundary(ep, ap);
}

async function getJson(url: string, timeoutMs = 10_000): Promise<unknown | null> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "user-agent": "dokyah-seed/1.0" },
    });
    clearTimeout(t);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function googleSearch(query: string): Promise<BookCandidate[]> {
  const key = process.env.GOOGLE_BOOKS_API_KEY;
  const url =
    `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}` +
    `&maxResults=10&fields=items(volumeInfo/industryIdentifiers,volumeInfo/title,volumeInfo/authors,volumeInfo/publisher,volumeInfo/publishedDate,volumeInfo/description,volumeInfo/language)` +
    (key ? `&key=${encodeURIComponent(key)}` : "");
  const data = (await getJson(url)) as {
    items?: { volumeInfo?: Record<string, unknown> }[];
  } | null;
  if (!data?.items) return [];
  return data.items
    .map((it): BookCandidate | null => {
      const vi = it.volumeInfo ?? {};
      const ids = (vi.industryIdentifiers as { type: string; identifier: string }[]) ?? [];
      const isbn =
        ids.find((i) => i.type === "ISBN_13")?.identifier ??
        ids.find((i) => i.type === "ISBN_10")?.identifier ??
        null;
      if (!isbn) return null;
      return {
        isbn,
        title: (vi.title as string | undefined) ?? "",
        authors: (vi.authors as string[] | undefined) ?? [],
        publisher: (vi.publisher as string | undefined) ?? null,
        publishedDate: (vi.publishedDate as string | undefined) ?? null,
        description: (vi.description as string | undefined) ?? null,
        language: (vi.language as string | undefined) ?? null,
        source: "google_books" as const,
      };
    })
    .filter((c): c is BookCandidate => c !== null);
}

async function openLibrarySearch(params: URLSearchParams): Promise<BookCandidate[]> {
  params.set("limit", "10");
  params.set(
    "fields",
    "key,title,author_name,isbn,publisher,first_publish_year,language",
  );
  const data = (await getJson(
    `https://openlibrary.org/search.json?${params.toString()}`,
  )) as { docs?: Record<string, unknown>[] } | null;
  if (!data?.docs) return [];
  return data.docs
    .flatMap((d) => {
      const isbns = ((d.isbn as string[]) ?? []).filter(
        (i) => /^\d{13}$/.test(i) || /^\d{9}[\dXx]$/.test(i),
      );
      if (!isbns.length) return [];
      const langs = (d.language as string[]) ?? [];
      // OL editions can list several languages; prefer Thai, then English,
      // then whatever was catalogued first.
      const language =
        langs.find((l) => isThaiLanguage(l)) ??
        (langs.includes("eng") ? "eng" : langs[0] ?? null);
      // One candidate per ISBN — different ISBNs can be different language
      // editions, and the seed verifies the looked-up title per ISBN.
      return isbns.slice(0, 4).map((isbn) => ({
        isbn,
        title: (d.title as string) ?? "",
        authors: (d.author_name as string[]) ?? [],
        publisher: ((d.publisher as string[]) ?? [])[0] ?? null,
        publishedDate: d.first_publish_year ? String(d.first_publish_year) : null,
        description: null,
        language,
        source: "open_library" as const,
      }));
    });
}

export interface SeedBookSpec {
  expectedTitle: string;
  expectedAuthor: string;
  /** Prefer a Thai-language edition when one exists (items 4–8 of the spec). */
  preferThaiEdition?: boolean;
}

/**
 * Find a verified candidate: author must match; title must be similar,
 * unless preferThaiEdition is set and a Thai edition by the same author
 * exists (translated titles legitimately differ).
 */
export async function findVerifiedCandidates(
  spec: SeedBookSpec,
): Promise<BookCandidate[]> {
  const candidates: BookCandidate[] = [];
  const seen = new Set<string>();
  const push = (list: BookCandidate[]) => {
    for (const c of list) {
      if (!seen.has(c.isbn)) {
        seen.add(c.isbn);
        candidates.push(c);
      }
    }
  };

  // Fielded queries first (highest precision), then loose queries.
  push(
    await googleSearch(
      `intitle:"${spec.expectedTitle}" inauthor:"${spec.expectedAuthor}"`,
    ),
  );
  push(
    await openLibrarySearch(
      new URLSearchParams({
        title: spec.expectedTitle,
        author: spec.expectedAuthor,
      }),
    ),
  );
  // Title-only OL query — the author param is fuzzy; we verify authors
  // ourselves anyway, and this surfaces editions the combined query misses.
  push(
    await openLibrarySearch(
      new URLSearchParams({ title: spec.expectedTitle }),
    ),
  );
  push(await googleSearch(`${spec.expectedTitle} ${spec.expectedAuthor}`));
  push(
    await openLibrarySearch(
      new URLSearchParams({ q: `${spec.expectedTitle} ${spec.expectedAuthor}` }),
    ),
  );

  const scored = candidates
    .map((c) => ({
      c,
      authorOk: authorMatches(spec.expectedAuthor, c.authors),
      titleSim: titleSimilarity(spec.expectedTitle, c.title),
      thai: isThaiLanguage(c.language),
    }))
    .filter((s) => s.authorOk);

  // 1) Thai editions preferred when requested.
  if (spec.preferThaiEdition) {
    const thai = scored
      .filter((s) => s.thai)
      .sort((a, b) => b.titleSim - a.titleSim);
    if (thai.length) return thai.map((s) => s.c);
  }

  // Language preference: Thai when requested; otherwise English (or unknown)
  // beats unrelated translations.
  const langScore = (c: BookCandidate): number => {
    if (isThaiLanguage(c.language)) return spec.preferThaiEdition ? 2 : 0;
    if (c.language === "eng" || c.language == null) return 1;
    return 0;
  };

  // 2) Title-matching candidates — strict check guards against different
  //    books by the same author. Caller verifies the looked-up title per
  //    ISBN (OL docs can group several language editions under one record).
  return scored
    .filter((s) => titleMatches(spec.expectedTitle, s.c.title))
    .sort(
      (a, b) =>
        langScore(b.c) - langScore(a.c) || b.titleSim - a.titleSim,
    )
    .map((s) => s.c);
}
