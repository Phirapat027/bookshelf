import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/lookup/cover";
import { bookUpsertSchema, reviewSchema } from "@/lib/validation";

describe("contrastRatio", () => {
  it("black vs white is 21", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
  });
  it("a color vs itself is 1", () => {
    expect(contrastRatio("#336699", "#336699")).toBeCloseTo(1, 5);
  });
});

describe("reviewSchema", () => {
  const base = { book_id: crypto.randomUUID(), rating: 5 };
  it("accepts 10–2000 char bodies", () => {
    expect(reviewSchema.safeParse({ ...base, body: "a".repeat(10) }).success).toBe(true);
    expect(reviewSchema.safeParse({ ...base, body: "a".repeat(2000) }).success).toBe(true);
  });
  it("rejects short/long bodies and bad ratings", () => {
    expect(reviewSchema.safeParse({ ...base, body: "สั้น" }).success).toBe(false);
    expect(reviewSchema.safeParse({ ...base, body: "a".repeat(2001) }).success).toBe(false);
    expect(reviewSchema.safeParse({ ...base, body: "0123456789", rating: 6 }).success).toBe(false);
    expect(reviewSchema.safeParse({ ...base, body: "0123456789", rating: 0 }).success).toBe(false);
  });
});

describe("bookUpsertSchema cover_url allowlist", () => {
  it("accepts allowlisted https covers", () => {
    const r = bookUpsertSchema.safeParse({
      title: "T",
      cover_url: "https://books.google.com/books/content?id=x",
    });
    expect(r.success).toBe(true);
  });
  it("rejects non-allowlisted domains and http", () => {
    expect(
      bookUpsertSchema.safeParse({ title: "T", cover_url: "https://evil.com/x.jpg" }).success,
    ).toBe(false);
    expect(
      bookUpsertSchema.safeParse({ title: "T", cover_url: "http://covers.openlibrary.org/x.jpg" }).success,
    ).toBe(false);
  });
});
