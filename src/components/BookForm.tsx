"use client";

import { useEffect, useRef, useState } from "react";
import type { BookFormat, BookWithMeta } from "@/lib/supabase/database.types";
import { BOOK_CATEGORIES } from "@/lib/categories";

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  book?: BookWithMeta | null; // when set → edit mode
}

interface BookFormData {
  title: string;
  author: string;
  publisher: string;
  year: number | null;
  synopsis: string;
  category: string;
  tags: string; // comma-separated raw input, parsed on save
  format: BookFormat;
  price: number | null;
  cover_url: string | null;
  cover_width: number | null;
  cover_height: number | null;
  cover_source: "google_books" | "open_library" | "manual" | null;
  dominant_color: string | null;
  text_color: string | null;
  spine_color: string | null;
}

const empty: BookFormData = {
  title: "",
  author: "",
  publisher: "",
  year: null,
  synopsis: "",
  category: "",
  tags: "",
  format: "print",
  price: null,
  cover_url: null,
  cover_width: null,
  cover_height: null,
  cover_source: null,
  dominant_color: null,
  text_color: null,
  spine_color: null,
};

export function BookForm({ open, onClose, onSaved, book }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState<BookFormData>(empty);
  const [sources, setSources] = useState<{ label: string; url: string | null }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEdit = !!book;

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      if (book) {
        setForm({
          title: book.title,
          author: book.author ?? "",
          publisher: book.publisher ?? "",
          year: book.year ? book.year + 543 : null,
          synopsis: book.synopsis ?? "",
          category: book.category ?? "",
          tags: (book.tags ?? []).join(", "),
          format: book.format,
          price: book.price != null ? Number(book.price) : null,
          cover_url: book.cover_url,
          cover_width: book.cover_width,
          cover_height: book.cover_height,
          cover_source: book.cover_source,
          dominant_color: book.dominant_color,
          text_color: book.text_color,
          spine_color: book.spine_color,
        });
        setSources(book.sources.map((s) => ({ label: s.label, url: s.url })));
      } else {
        setForm(empty);
        setSources([]);
      }
      setError(null);
    }
    if (!open && d.open) d.close();
  }, [open, book]);

  function set<K extends keyof BookFormData>(k: K, v: BookFormData[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload = {
        ...(isEdit && book ? { id: book.id } : {}),
        // ISBN is managed by seed/lookup, not this form — preserve on edit.
        isbn: isEdit && book ? book.isbn : null,
        title: form.title.trim(),
        author: form.author?.trim() || null,
        publisher: form.publisher?.trim() || null,
        category: form.category?.trim() || null,
        tags: form.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        format: form.format,
        year: form.year != null ? form.year - 543 : null,
        price: form.price ?? null,
        synopsis: form.synopsis?.trim() || null,
        cover_url: form.cover_url || null,
        cover_width: form.cover_width ?? null,
        cover_height: form.cover_height ?? null,
        cover_source:
          form.cover_url && !form.cover_source ? "manual" : (form.cover_source ?? null),
        dominant_color: form.dominant_color ?? null,
        text_color: form.text_color ?? null,
        spine_color: form.spine_color ?? null,
        sources: sources.filter((s) => s.label.trim()),
      };
      const res = await fetch("/api/books", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "บันทึกหนังสือไม่สำเร็จ กรุณาลองใหม่");
        return;
      }
      onSaved();
      onClose();
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="form book-form"
      aria-label={isEdit ? "แก้ไขหนังสือ" : "เพิ่มหนังสือเล่มใหม่"}
      onClose={onClose}
      onCancel={(e) => e.preventDefault()}
    >
      <button
        type="button"
        className="btn x"
        onClick={onClose}
        aria-label="ปิด"
      >
        ×
      </button>
      <h2 style={{ paddingRight: 56 }}>{isEdit ? "แก้ไขหนังสือ" : "เพิ่มหนังสือเล่มใหม่"}</h2>
      <form id="book-form" className="book-grid" onSubmit={save}>
        <label className="w">
          ชื่อเรื่อง *
          <input
            value={form.title}
            onChange={(e) => set("title", e.target.value)}
            required
            maxLength={300}
          />
        </label>
        <label>
          ผู้แต่ง
          <input
            value={form.author}
            onChange={(e) => set("author", e.target.value)}
            maxLength={200}
          />
        </label>
        <label>
          สำนักพิมพ์
          <input
            value={form.publisher}
            onChange={(e) => set("publisher", e.target.value)}
            maxLength={200}
          />
        </label>
        <label>
          หมวดหมู่
          <select
            value={form.category}
            onChange={(e) => set("category", e.target.value)}
          >
            <option value="">ไม่ระบุ</option>
            {BOOK_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
            {form.category &&
              !(BOOK_CATEGORIES as readonly string[]).includes(
                form.category,
              ) && <option value={form.category}>{form.category}</option>}
          </select>
        </label>
        <label>
          แท็ก
          <input
            type="text"
            placeholder="คั่นด้วยจุลภาค เช่น วาย, จบแล้ว"
            value={form.tags}
            onChange={(e) => set("tags", e.target.value)}
          />
        </label>
        <label>
          รูปแบบ
          <select
            value={form.format}
            onChange={(e) => set("format", e.target.value as BookFormat)}
          >
            <option value="print">หนังสือเล่ม</option>
            <option value="ebook">e-book</option>
            <option value="website">website</option>
            <option value="both">ทั้งสองแบบ</option>
          </select>
        </label>
        <label>
          ปีที่ออก (พ.ศ.)
          <input
            type="number"
            min={1600}
            max={2600}
            value={form.year ?? ""}
            onChange={(e) =>
              set("year", e.target.value ? Number(e.target.value) : null)
            }
          />
        </label>
        <label>
          ราคา (บาท)
          <input
            type="number"
            min={0}
            step="0.01"
            value={form.price ?? ""}
            onChange={(e) =>
              set("price", e.target.value ? Number(e.target.value) : null)
            }
          />
        </label>
        <label className="w">
          เรื่องย่อ
          <textarea
            className="synopsis"
            rows={3}
            value={form.synopsis}
            onChange={(e) => set("synopsis", e.target.value)}
            maxLength={5000}
          />
        </label>
        <label className="w">
          URL ภาพปก (เว้นว่างถ้าไม่มีปก)
          <input
            type="url"
            value={form.cover_url ?? ""}
            onChange={(e) => set("cover_url", e.target.value || null)}
            placeholder="https://…"
          />
        </label>
        {form.cover_url && (
          <div className="w">
            <img
              key={form.cover_url}
              src={form.cover_url}
              alt="ตัวอย่างภาพปก"
              className="cover-preview"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
              }}
            />
          </div>
        )}
        <div className="w spine-f">
          <span>สีสันหนังสือ (สันบนชั้น)</span>
          <span className="spine-row">
            {form.spine_color ? (
              <button
                type="button"
                className="btn"
                onClick={() => set("spine_color", null)}
              >
                ใช้อัตโนมัติ
              </button>
            ) : (
              <span className="note">เว้นว่าง = ใช้สีจากภาพปก</span>
            )}
            <input
              type="color"
              value={form.spine_color ?? "#cccccc"}
              onChange={(e) => set("spine_color", e.target.value)}
              aria-label="เลือกสีสันหนังสือ"
            />
          </span>
        </div>
        <div className="w srcs">
          <p className="note" style={{ margin: "0 0 6px" }}>
            ลิงก์ “อ่านได้ที่”:
          </p>
          {sources.map((s, i) => (
            <div key={i} className="src-row">
              <input
                className="src-name"
                value={s.label}
                onChange={(e) =>
                  setSources((arr) =>
                    arr.map((x, j) =>
                      j === i ? { ...x, label: e.target.value } : x,
                    ),
                  )
                }
                placeholder="ชื่อ เช่น MeBa / Also Me / ReadAWrite"
                maxLength={100}
              />
              <input
                className="src-url"
                type="url"
                value={s.url ?? ""}
                onChange={(e) =>
                  setSources((arr) =>
                    arr.map((x, j) =>
                      j === i ? { ...x, url: e.target.value || null } : x,
                    ),
                  )
                }
                placeholder="https://… (เว้นว่างได้)"
              />
              <button
                type="button"
                className="btn"
                onClick={() =>
                  setSources((arr) => arr.filter((_, j) => j !== i))
                }
              >
                ลบ
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn src-add"
            onClick={() => setSources((arr) => [...arr, { label: "", url: null }])}
          >
            + เพิ่มลิงก์
          </button>
        </div>
        {error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}
      </form>
      <div className="fa">
        <button type="button" className="btn" onClick={onClose}>
          ยกเลิก
        </button>
        <button className="btn on" form="book-form" disabled={busy}>
          {busy ? "กำลังบันทึก…" : "บันทึก"}
        </button>
      </div>
    </dialog>
  );
}
