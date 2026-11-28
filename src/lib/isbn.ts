// ISBN-10 / ISBN-13 normalization and check-digit validation.

export function normalizeIsbn(input: string): string {
  return input.replace(/[\s-]/g, "");
}

export function isValidIsbn(input: string): boolean {
  const isbn = normalizeIsbn(input);
  if (/^\d{9}[\dXx]$/.test(isbn)) return isbn10Check(isbn);
  if (/^\d{13}$/.test(isbn)) return isbn13Check(isbn);
  return false;
}

function isbn10Check(isbn: string): boolean {
  const digits = isbn.slice(0, 9).split("").map(Number);
  const check = isbn[9].toUpperCase() === "X" ? 10 : Number(isbn[9]);
  if (Number.isNaN(check)) return false;
  const sum = digits.reduce((acc, d, i) => acc + d * (10 - i), 0) + check;
  return sum % 11 === 0;
}

function isbn13Check(isbn: string): boolean {
  const sum = isbn
    .slice(0, 12)
    .split("")
    .reduce((acc, d, i) => acc + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  const check = (10 - (sum % 10)) % 10;
  return check === Number(isbn[12]);
}

/** Convert ISBN-10 to ISBN-13 (with check digit) when possible. */
export function isbn10To13(isbn10: string): string | null {
  const clean = normalizeIsbn(isbn10).toUpperCase();
  if (!/^\d{9}[\dX]$/.test(clean) || !isbn10Check(clean)) return null;
  const core = "978" + clean.slice(0, 9);
  const sum = core.split("").reduce((acc, d, i) => acc + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return core + String((10 - (sum % 10)) % 10);
}
