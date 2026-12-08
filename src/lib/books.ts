import { createClient } from "@/lib/supabase/server";
import type { BookSource, BookStats, BookWithMeta } from "@/lib/supabase/database.types";

export async function fetchBooks(): Promise<BookWithMeta[]> {
  const supabase = await createClient();

  const { data: books, error } = await supabase
    .from("books")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) throw error;
  if (!books?.length) return [];

  const ids = books.map((b) => b.id);

  const [statsRes, sourcesRes] = await Promise.all([
    supabase.from("book_stats").select("*").in("book_id", ids),
    supabase.from("book_sources").select("*").in("book_id", ids),
  ]);

  const statsMap = new Map<string, BookStats>(
    (statsRes.data ?? []).map((s) => [s.book_id, s as BookStats]),
  );
  const sourcesMap = new Map<string, BookSource[]>();
  for (const s of (sourcesRes.data ?? []) as BookSource[]) {
    const arr = sourcesMap.get(s.book_id) ?? [];
    arr.push(s);
    sourcesMap.set(s.book_id, arr);
  }

  return books.map((b) => {
    const st = statsMap.get(b.id);
    return {
      ...(b as Omit<BookWithMeta, "avg_rating" | "review_count" | "sources">),
      tags: (b as { tags?: string[] }).tags ?? [],
      avg_rating: st?.avg_rating ?? null,
      review_count: st?.review_count ?? 0,
      sources: sourcesMap.get(b.id) ?? [],
    };
  });
}
