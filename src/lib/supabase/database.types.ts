// Types mirroring supabase/migrations/20251128000000_init.sql
// (Regenerate-compatible shape; `npm run gen:types` output can replace this file.)

export type UserRole = "user" | "admin";
export type BookFormat = "ebook" | "print" | "both" | "website";
export type CoverSource = "google_books" | "open_library" | "manual";

export interface Profile {
  id: string;
  display_name: string;
  role: UserRole;
  created_at: string;
}

export interface Book {
  id: string;
  isbn: string | null;
  title: string;
  author: string | null;
  publisher: string | null;
  category: string | null;
  tags: string[];
  format: BookFormat;
  year: number | null;
  price: number | null;
  synopsis: string | null;
  cover_url: string | null;
  cover_width: number | null;
  cover_height: number | null;
  cover_source: CoverSource | null;
  dominant_color: string | null;
  text_color: string | null;
  spine_color: string | null;
  created_at: string;
}

export interface BookSource {
  id: string;
  book_id: string;
  label: string;
  url: string | null;
  created_at: string;
}

export interface Review {
  id: string;
  book_id: string;
  user_id: string;
  rating: number;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface BookStats {
  book_id: string;
  avg_rating: number | null;
  review_count: number;
}

export interface BookWithMeta extends Book {
  avg_rating: number | null;
  review_count: number;
  sources: BookSource[];
}

export interface ReviewWithAuthor extends Review {
  author_name: string;
}

export type ReactionTarget = "review" | "comment";

export interface ReviewComment {
  id: string;
  review_id: string;
  user_id: string;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface ReviewCommentWithAuthor extends ReviewComment {
  author_name: string;
}

export interface Reaction {
  id: string;
  target_type: ReactionTarget;
  target_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}
