import { describe, expect, it } from "vitest";
import {
  authorMatches,
  isThaiLanguage,
  titleMatches,
  titleSimilarity,
} from "../../../scripts/lib/book-search";

describe("authorMatches", () => {
  it("matches Thai author names", () => {
    expect(authorMatches("งามพรรณ เวชชาชีวะ", ["งามพรรณ เวชชาชีวะ"])).toBe(true);
    expect(authorMatches("เสนีย์ เสาวพงศ์", ["เสนีย์ เสาวพงศ์"])).toBe(true);
  });
  it("matches western names", () => {
    expect(authorMatches("Yuval Noah Harari", ["Yuval Noah Harari"])).toBe(true);
    expect(authorMatches("James Clear", ["James Clear"])).toBe(true);
    expect(authorMatches("George Orwell", ["George Orwell"])).toBe(true);
    expect(
      authorMatches("Antoine de Saint-Exupéry", ["Antoine de Saint-Exupéry"]),
    ).toBe(true);
  });
  it("tolerates partial catalog author records", () => {
    expect(authorMatches("Yuval Noah Harari", ["Yuval Harari"])).toBe(true);
    expect(authorMatches("Haruki Murakami", ["Haruki Murakami"])).toBe(true);
  });
  it("rejects different authors", () => {
    expect(authorMatches("James Clear", ["Yuval Noah Harari"])).toBe(false);
    expect(authorMatches("Haruki Murakami", ["Someone Else"])).toBe(false);
  });
});

describe("titleSimilarity (Jaccard)", () => {
  it("scores identical titles 1", () => {
    expect(titleSimilarity("Sapiens", "Sapiens")).toBe(1);
  });
  it("gives moderate score to spin-offs (titleMatches rejects them)", () => {
    // Jaccard alone can't fully separate these — titleMatches adds the
    // prefix rule that does the real rejection (tested below).
    expect(
      titleSimilarity("The Little Prince", "A Day with the Little Prince"),
    ).toBeGreaterThan(0.5);
    expect(
      titleMatches("The Little Prince", "A Day with the Little Prince"),
    ).toBe(false);
  });
  it("scores unrelated titles 0", () => {
    expect(titleSimilarity("1984", "The Great Gatsby")).toBe(0);
  });
});

describe("titleMatches (strict)", () => {
  it("accepts exact and subtitle titles", () => {
    expect(titleMatches("Sapiens", "Sapiens")).toBe(true);
    expect(
      titleMatches("Atomic Habits", "Atomic Habits: An Easy & Proven Way"),
    ).toBe(true);
    expect(titleMatches("The Little Prince", "The Little Prince")).toBe(true);
    expect(
      titleMatches("Atomic Habits", "Atomic Habits Workbook"),
    ).toBe(false);
    expect(titleMatches("1984", "1984 Study Guide")).toBe(false);
  });
  it("rejects different works sharing keywords", () => {
    expect(
      titleMatches("The Little Prince", "A Day with the Little Prince"),
    ).toBe(false);
    expect(titleMatches("1984", "Nineteen Eighty-Four")).toBe(false);
  });
});

describe("isThaiLanguage", () => {
  it("accepts ISO-639-1 and 639-2 Thai codes", () => {
    expect(isThaiLanguage("th")).toBe(true);
    expect(isThaiLanguage("tha")).toBe(true);
    expect(isThaiLanguage("eng")).toBe(false);
    expect(isThaiLanguage(null)).toBe(false);
  });
});
