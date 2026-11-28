import { describe, expect, it } from "vitest";
import { isValidIsbn, isbn10To13, normalizeIsbn } from "@/lib/isbn";

describe("normalizeIsbn", () => {
  it("strips spaces and hyphens", () => {
    expect(normalizeIsbn("978-0-13-235088-4")).toBe("9780132350884");
  });
});

describe("isValidIsbn", () => {
  it("accepts valid ISBN-13", () => {
    expect(isValidIsbn("9780132350884")).toBe(true); // Clean Code
    expect(isValidIsbn("9780141439518")).toBe(true); // Pride and Prejudice
  });
  it("accepts valid ISBN-10 incl. X check digit", () => {
    expect(isValidIsbn("0306406152")).toBe(true); // Clean Code ISBN-10
    expect(isValidIsbn("0-306-40615-2")).toBe(true);
    expect(isValidIsbn("043942089X")).toBe(true); // Harry Potter ISBN-10
  });
  it("rejects bad check digits", () => {
    expect(isValidIsbn("9780132350885")).toBe(false);
    expect(isValidIsbn("0306406153")).toBe(false);
  });
  it("rejects wrong lengths", () => {
    expect(isValidIsbn("123")).toBe(false);
    expect(isValidIsbn("abcdefghijklm")).toBe(false);
  });
});

describe("isbn10To13", () => {
  it("converts ISBN-10 to ISBN-13", () => {
    expect(isbn10To13("0306406152")).toBe("9780306406157");
  });
  it("returns null for invalid input", () => {
    expect(isbn10To13("0306406153")).toBeNull();
  });
});
