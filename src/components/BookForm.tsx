"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import { isValidIsbn } from "@/lib/isbn";
import type { BookFormat, BookWithMeta } from "@/lib/supabase/database.types";

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  book?: BookWithMeta | null; // when set → edit mode
}

interface LookupBook {
  isbn: string;
  title: string;
  author: string | null;
  publisher: string | null;
  year: number | null;
  synopsis: string | null;
  category: string | null;
  format: BookFormat;
  price: number | null;
  cover_url: string | null;
  cover_width: number | null;
  cover_height: number | null;
  cover_source: "google_books" | "open_library" | "manual" | null;
  dominant_color: string | null;
  text_color: string | null;
  sources: { label: string; url: string | null }[];
}

const empty: LookupBook = {
  isbn: "",
  title: "",
  author: "",
  publisher: "",
  year: null,
  synopsis: "",
  category: "",
  format: "print",
  price: null,
  cover_url: null,
  cover_width: null,
  cover_height: null,
  cover_source: null,
  dominant_color: null,
  text_color: null,
  sources: [],
};

export function BookForm({ open, onClose, onSaved, book }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isbnInput, setIsbnInput] = useState("");
  const [form, setForm] = useState<LookupBook>(empty);
  const [sources, setSources] = useState<{ label: string; url: string | null }[]>([]);
  const [looking, setLooking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isEdit = !!book;

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      if (book) {
        setIsbnInput(book.isbn ?? "");
        setForm({
          isbn: book.isbn ?? "",
          title: book.title,
          author: book.author ?? "",
          publisher: book.publisher ?? "",
          year: book.year,
          synopsis: book.synopsis ?? "",
          category: book.category ?? "",
          format: book.format,
          price: book.price != null ? Number(book.price) : null,
          cover_url: book.cover_url,
          cover_width: book.cover_width,
          cover_height: book.cover_height,
          cover_source: book.cover_source,
          dominant_color: book.dominant_color,
          text_color: book.text_color,
          sources: [],
        });
        setSources(book.sources.map((s) => ({ label: s.label, url: s.url })));
      } else {
        setIsbnInput("");
        setForm(empty);
        setSources([]);
      }
      setError(null);
      setNotice(null);
    }
    if (!open && d.open) d.close();
  }, [open, book]);

  async function lookup() {
    setLooking(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/books/lookup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ isbn: isbnInput }),
      });
      const data = await res.json();
      if (!res.ok || !data.found || !data.book) {
        setError(data.message ?? data.error ?? "ดึงข้อมูลไม่สำเร็จ");
        return;
      }
      const b = data.book as LookupBook;
      setForm({ ...b, sources: [] });
      setSources(b.sources ?? []);
      setNotice(
        b.cover_url
          ? "ดึงข้อมูลสำเร็จ ตรวจสอบข้อมูลและปกก่อนบันทึก"
          : "ดึงข้อมูลสำเร็จ แต่ไม่พบภาพปกจริง — สามารถใส่ URL ภาพปกเองหรือบันทึกแบบไม่มีปก",
      );
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่");
    } finally {
      setLooking(false);
    }
  }

  function set<K extends keyof LookupBook>(k: K, v: LookupBook[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = createClient();
    try {
      const row = {
        isbn: form.isbn || null,
        title: form.title.trim(),
        author: form.author?.trim() || null,
        publisher: form.publisher?.trim() || null,
        category: form.category?.trim() || null,
        format: form.format,
        year: form.year ?? null,
        price: form.price ?? null,
        synopsis: form.synopsis?.trim() || null,
        cover_url: form.cover_url || null,
        cover_width: form.cover_width ?? null,
        cover_height: form.cover_height ?? null,
        cover_source:
          form.cover_url && !form.cover_source ? "manual" : form.cover_source,
        dominant_color: form.dominant_color ?? null,
        text_color: form.text_color ?? null,
      };
      let bookId: string;
      if (isEdit && book) {
        const { error: err } = await supabase
          .from("books")
          .update(row)
          .eq("id", book.id);
        if (err) throw err;
        bookId = book.id;
        await supabase.from("book_sources").delete().eq("book_id", bookId);
      } else {
        const { data, error: err } = await supabase
          .from("books")
          .insert(row)
          .select("id")
          .single();
        if (err) throw err;
        bookId = data.id;
      }
      if (sources.length) {
        const { error: err } = await supabase.from("book_sources").insert(
          sources.map((s) => ({
            book_id: bookId,
            label: s.label,
            url: s.url || null,
          })),
        );
        if (err) throw err;
      }
      onSaved();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setError(
        msg.includes("duplicate") || msg.includes("23505")
          ? "มีหนังสือที่ใช้ ISBN นี้อยู่แล้ว"
          : "บันทึกหนังสือไม่สำเร็จ กรุณาลองใหม่",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="form"
      aria-label={isEdit ? "แก้ไขหนังสือ" : "เพิ่มหนังสือเล่มใหม่"}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <h2>{isEdit ? "แก้ไขหนังสือ" : "เพิ่มหนังสือเล่มใหม่"}</h2>
      {!isEdit && (
        <div className="lookup">
          <label className="w">
            ISBN (ดึงข้อมูลอัตโนมัติ)
            <input
              value={isbnInput}
              onChange={(e) => setIsbnInput(e.target.value)}
              placeholder="เช่น 9786161833351"
              inputMode="numeric"
            />
          </label>
          <div className="fa" style={{ marginTop: 0 }}>
            <button
              type="button"
              className="btn"
              disabled={looking || !isValidIsbn(isbnInput)}
              onClick={lookup}
            >
              {looking ? "กำลังดึงข้อมูล…" : "ดึงข้อมูลจาก ISBN"}
            </button>
          </div>
          {form.cover_url && (
            <div className="lookup-preview">
              <Image
                src={form.cover_url}
                alt="ตัวอย่างภาพปก"
                width={72}
                height={108}
                unoptimized={false}
              />
              <div>
                <b>{form.title}</b>
                <p className="note" style={{ margin: "4px 0 0" }}>
                  {form.author ?? ""}
                  {form.cover_source ? ` · ปกจาก ${form.cover_source}` : ""}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
      <form className="grid" onSubmit={save}>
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
            value={form.author ?? ""}
            onChange={(e) => set("author", e.target.value)}
            maxLength={200}
          />
        </label>
        <label>
          สำนักพิมพ์
          <input
            value={form.publisher ?? ""}
            onChange={(e) => set("publisher", e.target.value)}
            maxLength={200}
          />
        </label>
        <label>
          หมวดหมู่
          <input
            value={form.category ?? ""}
            onChange={(e) => set("category", e.target.value)}
            maxLength={100}
            placeholder="เช่น นิยาย"
          />
        </label>
        <label>
          รูปแบบ
          <select
            value={form.format}
            onChange={(e) => set("format", e.target.value as BookFormat)}
          >
            <option value="print">หนังสือเล่ม</option>
            <option value="ebook">อีบุ๊ก</option>
            <option value="both">ทั้งสองแบบ</option>
          </select>
        </label>
        <label>
          ปีที่ออก
          <input
            type="number"
            min={1000}
            max={2100}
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
            rows={3}
            value={form.synopsis ?? ""}
            onChange={(e) => set("synopsis", e.target.value)}
            maxLength={5000}
          />
        </label>
        <label className="w">
          URL ภาพปก (ต้องเป็น https จากโดเมนที่อนุญาต — เว้นว่างถ้าไม่มีปก)
          <input
            type="url"
            value={form.cover_url ?? ""}
            onChange={(e) => set("cover_url", e.target.value || null)}
            placeholder="https://books.google.com/… หรือ https://covers.openlibrary.org/…"
          />
        </label>
        {sources.length > 0 && (
          <div className="w">
            <p className="note" style={{ margin: "0 0 4px" }}>
              ลิงก์ “อ่านได้ที่” (จากข้อมูลที่ดึงมา):
            </p>
            <div className="chips">
              {sources.map((s, i) => (
                <span key={i}>{s.label}</span>
              ))}
            </div>
          </div>
        )}
        {notice && <p className="note w">{notice}</p>}
        {error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}
        <div className="fa">
          <button type="button" className="btn" onClick={onClose}>
            ยกเลิก
          </button>
          <button className="btn on" disabled={busy}>
            {busy ? "กำลังบันทึก…" : "บันทึก"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
