import { z } from "zod";

export const passwordSchema = z
  .string()
  .min(10, "รหัสผ่านต้องมีอย่างน้อย 10 ตัวอักษร")
  .max(128);

export const signUpSchema = z.object({
  displayName: z.string().trim().min(1, "กรุณาระบุชื่อที่แสดง").max(80),
  email: z.string().trim().email("รูปแบบอีเมลไม่ถูกต้อง").max(254),
  password: passwordSchema,
});

export const signInSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

export const reviewBodySchema = z
  .string()
  .trim()
  .min(10, "รีวิวต้องมีอย่างน้อย 10 ตัวอักษร")
  .max(2000, "รีวิวยาวเกินไป (สูงสุด 2000 ตัวอักษร)");

export const reviewSchema = z.object({
  book_id: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  body: reviewBodySchema,
});

export const bookUpsertSchema = z.object({
  isbn: z.string().trim().max(20).nullish(),
  title: z.string().trim().min(1).max(300),
  author: z.string().trim().max(200).nullish(),
  publisher: z.string().trim().max(200).nullish(),
  category: z.string().trim().max(100).nullish(),
  format: z.enum(["ebook", "print", "both"]).default("print"),
  year: z.number().int().min(1000).max(2100).nullish(),
  price: z.number().min(0).max(1000000).nullish(),
  synopsis: z.string().trim().max(5000).nullish(),
  cover_url: z
    .string()
    .url()
    .refine(
      (u) => {
        try {
          const url = new URL(u);
          return (
            url.protocol === "https:" &&
            (url.hostname === "books.google.com" ||
              url.hostname === "covers.openlibrary.org")
          );
        } catch {
          return false;
        }
      },
      { message: "cover_url ต้องมาจากโดเมนที่อนุญาต" },
    )
    .nullish(),
  cover_width: z.number().int().positive().nullish(),
  cover_height: z.number().int().positive().nullish(),
  cover_source: z.enum(["google_books", "open_library", "manual"]).nullish(),
  dominant_color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "สีต้องเป็น #rrggbb")
    .nullish(),
  text_color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "สีต้องเป็น #rrggbb")
    .nullish(),
  sources: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(100),
        url: z.string().url().max(2000).nullish(),
      }),
    )
    .max(20)
    .default([]),
});

export const isbnLookupSchema = z.object({
  isbn: z.string().trim().min(10).max(20),
});
