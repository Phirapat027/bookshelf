"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import type {
  BookSource,
  BookWithMeta,
  Review,
  ReviewWithAuthor,
} from "@/lib/supabase/database.types";
import { reviewBodySchema } from "@/lib/validation";

interface Props {
  book: BookWithMeta | null;
  user: { id: string; name: string } | null;
  isAdmin: boolean;
  onClose: () => void;
  onBooksChanged: () => void;
  onOpenAuth: () => void;
  onEditBook?: (book: BookWithMeta) => void;
}

const FORMAT_LABEL: Record<string, string> = {
  ebook: "อีบุ๊ก",
  print: "หนังสือเล่ม",
  both: "ทั้งสองแบบ",
};

const SOURCE_LABEL: Record<string, string> = {
  google_books: "Google Books",
  open_library: "Open Library",
  manual: "ภาพปกที่เพิ่มเอง",
};

function Stars({ value, size = 18 }: { value: number; size?: number }) {
  const full = Math.round(value);
  return (
    <span
      className="stars"
      style={{ fontSize: size }}
      role="img"
      aria-label={`${value} จาก 5 ดาว`}
    >
      {"★".repeat(full)}
      {"☆".repeat(5 - full)}
    </span>
  );
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("th-TH", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function BookDetail({
  book,
  user,
  isAdmin,
  onClose,
  onBooksChanged,
  onOpenAuth,
  onEditBook,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [reviews, setReviews] = useState<ReviewWithAuthor[]>([]);
  const [myReview, setMyReview] = useState<Review | null>(null);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = book !== null;

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const loadReviews = useCallback(async () => {
    if (!book) return;
    const supabase = createClient();
    const { data, error: err } = await supabase
      .from("reviews")
      .select("*, profiles(display_name)")
      .eq("book_id", book.id)
      .order("created_at", { ascending: false });
    if (err) {
      setError("โหลดรีวิวไม่สำเร็จ");
      return;
    }
    const rows = (data ?? []).map((r: Review & { profiles?: { display_name: string } | { display_name: string }[] }) => ({
      ...r,
      author_name:
        (Array.isArray(r.profiles) ? r.profiles[0]?.display_name : r.profiles?.display_name) ||
        "ไม่ระบุชื่อ",
    })) as ReviewWithAuthor[];
    setReviews(rows);
    setMyReview(rows.find((r) => r.user_id === user?.id) ?? null);
  }, [book, user?.id]);

  useEffect(() => {
    setReviews([]);
    setMyReview(null);
    setEditing(false);
    setError(null);
    setRating(0);
    setBody("");
    void loadReviews();
  }, [book?.id, loadReviews]);

  if (!book) {
    return <dialog ref={dialogRef} className="pg" aria-label="รายละเอียดหนังสือ" />;
  }

  const avg = book.avg_rating;
  const count = book.review_count ?? 0;
  const hasCover = !!book.cover_url;

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!book || !user) return;
    setError(null);
    const parsed = reviewBodySchema.safeParse(body);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "ข้อมูลรีวิวไม่ถูกต้อง");
      return;
    }
    if (rating < 1 || rating > 5) {
      setError("กรุณาเลือกคะแนน 1–5 ดาว");
      return;
    }
    setBusy(true);
    const supabase = createClient();
    try {
      if (myReview && !editing) {
        // shouldn't happen; guard anyway
        return;
      }
      if (myReview) {
        const { error: err } = await supabase
          .from("reviews")
          .update({ rating, body: parsed.data })
          .eq("id", myReview.id);
        if (err) throw err;
      } else {
        const { error: err } = await supabase.from("reviews").insert({
          book_id: book.id,
          user_id: user!.id,
          rating,
          body: parsed.data,
        });
        if (err) throw err;
      }
      setEditing(false);
      setBody("");
      setRating(0);
      await loadReviews();
      onBooksChanged();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setError(
        msg.includes("duplicate") || msg.includes("23505")
          ? "คุณมีรีวิวของเล่มนี้อยู่แล้ว"
          : "ส่งรีวิวไม่สำเร็จ กรุณาลองใหม่",
      );
    } finally {
      setBusy(false);
    }
  }

  async function deleteReview() {
    if (!myReview || !book) return;
    if (!window.confirm("ลบรีวิวของคุณ?")) return;
    setBusy(true);
    const supabase = createClient();
    const { error: err } = await supabase
      .from("reviews")
      .delete()
      .eq("id", myReview.id);
    setBusy(false);
    if (err) {
      setError("ลบรีวิวไม่สำเร็จ");
      return;
    }
    await loadReviews();
    onBooksChanged();
  }

  async function deleteBook() {
    if (!isAdmin || !book) return;
    if (!window.confirm(`ลบ “${book.title}” ออกจากชั้นหนังสือ?`)) return;
    const res = await fetch(`/api/books?id=${encodeURIComponent(book.id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setError("ลบหนังสือไม่สำเร็จ");
      return;
    }
    onBooksChanged();
    onClose();
  }

  const priceText =
    book.price != null ? `${Number(book.price).toLocaleString("th-TH")} บาท` : "-";

  return (
    <dialog
      ref={dialogRef}
      className="pg"
      aria-label={`รายละเอียดหนังสือ ${book.title}`}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className="detail">
        <button type="button" className="btn x" onClick={onClose} aria-label="ปิด">
          ×
        </button>
        <div className="pcv">
          {hasCover ? (
            <Image
              src={book.cover_url!}
              alt={`ปกหนังสือ ${book.title}`}
              width={Math.round(
                ((book.cover_width ?? 300) / (book.cover_height ?? 450)) * 720,
              )}
              height={720}
              sizes="240px"
              unoptimized
              priority
            />
          ) : (
            <div className="pcv-fallback">
              <b style={{ fontFamily: "var(--serif)", fontSize: 22 }}>
                {book.title}
              </b>
              <small>{book.author ?? ""}</small>
              <span className="note">ไม่มีภาพปก</span>
            </div>
          )}
          {hasCover && book.cover_source && (
            <p className="credit">
              ภาพปก: {SOURCE_LABEL[book.cover_source] ?? book.cover_source}
            </p>
          )}
        </div>
        <div className="body">
          <div className="hd">
            <h2>{book.title}</h2>
            <p className="by">{book.author ?? "ไม่ระบุผู้แต่ง"}</p>
            <Stars value={avg ?? 0} />
            <span className="note">
              {count > 0 ? ` (${count} รีวิว)` : " (ยังไม่มีรีวิว)"}
            </span>
          </div>
          <dl className="facts">
            <div>
              <dt>สำนักพิมพ์</dt>
              <dd>{book.publisher || "-"}</dd>
            </div>
            <div>
              <dt>หมวดหมู่</dt>
              <dd>{book.category || "-"}</dd>
            </div>
            <div>
              <dt>รูปแบบ</dt>
              <dd>{FORMAT_LABEL[book.format] ?? book.format}</dd>
            </div>
            <div>
              <dt>ปีที่ออก</dt>
              <dd>{book.year ?? "-"}</dd>
            </div>
            <div>
              <dt>ราคา</dt>
              <dd>{priceText}</dd>
            </div>
            <div>
              <dt>คะแนนเฉลี่ย</dt>
              <dd>
                {avg != null ? `${Number(avg).toFixed(1)} / 5` : "-"}
              </dd>
            </div>
          </dl>
          <div className="cols">
            <h3>เรื่องย่อ</h3>
            <p>{book.synopsis || "ยังไม่มีเรื่องย่อ"}</p>
          </div>

          <div className="cols">
            <h3>รีวิว</h3>
            {error && (
              <p className="err" role="alert">
                {error}
              </p>
            )}
            <div className="rev-list">
              {reviews.length === 0 && (
                <p className="note">ยังไม่มีรีวิว — เป็นคนแรกที่รีวิวเล่มนี้</p>
              )}
              {reviews.map((r) => (
                <article className="rev" key={r.id}>
                  <div className="meta">
                    <b>{r.author_name}</b>
                    <Stars value={r.rating} size={14} />
                    <span>{fmtDate(r.created_at)}</span>
                  </div>
                  <p style={{ margin: "6px 0 0", fontFamily: "var(--sans)", fontSize: 15, lineHeight: 1.7 }}>
                    {r.body}
                  </p>
                </article>
              ))}
            </div>

            {user ? (
              myReview && !editing ? (
                <div className="rev">
                  <div className="meta">
                    <b>รีวิวของคุณ</b>
                    <Stars value={myReview.rating} size={14} />
                    <span>{fmtDate(myReview.updated_at)}</span>
                  </div>
                  <p style={{ margin: "6px 0 0", fontFamily: "var(--sans)", fontSize: 15, lineHeight: 1.7 }}>
                    {myReview.body}
                  </p>
                  <div className="row">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setEditing(true);
                        setRating(myReview.rating);
                        setBody(myReview.body);
                      }}
                    >
                      แก้ไข
                    </button>
                    <button
                      type="button"
                      className="btn danger"
                      disabled={busy}
                      onClick={deleteReview}
                    >
                      ลบรีวิว
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={submitReview}>
                  <div
                    className="stars-input"
                    role="radiogroup"
                    aria-label="คะแนน"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={rating === n}
                        aria-label={`${n} ดาว`}
                        className={n <= rating ? "on" : ""}
                        onClick={() => setRating(n)}
                      >
                        ★
                      </button>
                    ))}
                  </div>
                  <textarea
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    rows={4}
                    minLength={10}
                    maxLength={2000}
                    placeholder="เขียนรีวิวของคุณ (10–2000 ตัวอักษร)"
                    aria-label="เนื้อหารีวิว"
                    required
                  />
                  <div className="row">
                    {editing && (
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          setEditing(false);
                          setRating(0);
                          setBody("");
                        }}
                      >
                        ยกเลิก
                      </button>
                    )}
                    <button className="btn on" disabled={busy}>
                      {busy ? "กำลังส่ง…" : editing ? "บันทึกรีวิว" : "ส่งรีวิว"}
                    </button>
                  </div>
                </form>
              )
            ) : (
              <p className="note">
                <button
                  type="button"
                  className="btn"
                  onClick={onOpenAuth}
                >
                  เข้าสู่ระบบเพื่อเขียนรีวิว
                </button>
              </p>
            )}
          </div>

          <div className="acts">
            <div className="chips">
              <h3 style={{ margin: 0 }}>อ่านได้ที่</h3>
              {book.sources.length > 0 ? (
                book.sources.map((s: BookSource) =>
                  s.url ? (
                    <a key={s.id} href={s.url} target="_blank" rel="noreferrer">
                      <span>{s.label}</span>
                    </a>
                  ) : (
                    <span key={s.id}>{s.label}</span>
                  ),
                )
              ) : (
                <span>-</span>
              )}
            </div>
            {isAdmin && (
              <div style={{ display: "flex", gap: 8 }}>
                {onEditBook && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => onEditBook(book)}
                  >
                    แก้ไข
                  </button>
                )}
                <button type="button" className="btn danger" onClick={deleteBook}>
                  ลบเล่มนี้
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
