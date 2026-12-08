"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import type {
  BookSource,
  BookWithMeta,
  Reaction,
  ReactionTarget,
  Review,
  ReviewCommentWithAuthor,
  ReviewWithAuthor,
} from "@/lib/supabase/database.types";
import { reviewBodySchema } from "@/lib/validation";

interface Props {
  book: BookWithMeta | null;
  user: { id: string; name: string } | null;
  isAdmin: boolean;
  nav?: { prev: boolean; next: boolean; go: (d: 1 | -1) => void } | null;
  onClose: () => void;
  onBooksChanged: () => void;
  onOpenAuth: () => void;
  onEditBook?: (book: BookWithMeta) => void;
}

const FORMAT_LABEL: Record<string, string> = {
  ebook: "e-book",
  print: "หนังสือเล่ม",
  both: "ทั้งสองแบบ",
  website: "เว็บไซต์",
};

const RATING_LABEL = ["", "แย่มาก", "แย่", "ปานกลาง", "ดี", "ยอดเยี่ยม"];

const REACTIONS: {
  key: string;
  label: string;
  filled?: boolean;
  icon: ReactNode;
}[] = [
  {
    key: "like",
    label: "ถูกใจ",
    filled: true,
    icon: (
      <path d="M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.3l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z" />
    ),
  },
  {
    key: "love",
    label: "รัก",
    filled: true,
    icon: (
      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
    ),
  },
  {
    key: "haha",
    label: "หัวเราะ",
    icon: (
      <>
        <circle cx="12" cy="12" r="9" />
        <circle cx="9" cy="10" r="1.4" fill="currentColor" stroke="none" />
        <circle cx="15" cy="10" r="1.4" fill="currentColor" stroke="none" />
        <path
          d="M8 14h8c0 3.2-1.8 5-4 5s-4-1.8-4-5z"
          fill="currentColor"
          stroke="none"
        />
      </>
    ),
  },
  {
    key: "wow",
    label: "ว้าว",
    icon: (
      <>
        <circle cx="12" cy="12" r="9" />
        <circle cx="9" cy="10" r="1.4" fill="currentColor" stroke="none" />
        <circle cx="15" cy="10" r="1.4" fill="currentColor" stroke="none" />
        <circle cx="12" cy="16.5" r="1.7" fill="currentColor" stroke="none" />
      </>
    ),
  },
  {
    key: "sad",
    label: "เศร้า",
    icon: (
      <>
        <circle cx="12" cy="12" r="9" />
        <circle cx="9" cy="10" r="1.4" fill="currentColor" stroke="none" />
        <circle cx="15" cy="10" r="1.4" fill="currentColor" stroke="none" />
        <path d="M8.5 16.5Q12 12 15.5 16.5" />
      </>
    ),
  },
  {
    key: "angry",
    label: "โกรธ",
    icon: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M7.5 9.5l3 1.5M16.5 9.5l-3 1.5" />
        <circle cx="9" cy="12" r="1.4" fill="currentColor" stroke="none" />
        <circle cx="15" cy="12" r="1.4" fill="currentColor" stroke="none" />
        <path d="M8.5 17Q12 12.5 15.5 17" />
      </>
    ),
  },
];

function ReactionBar({
  targetType,
  targetId,
  reactions,
  userId,
  onToggle,
}: {
  targetType: ReactionTarget;
  targetId: string;
  reactions: Reaction[];
  userId: string | null;
  onToggle: (t: ReactionTarget, id: string, e: string) => void;
}) {
  const rows = reactions.filter(
    (r) => r.target_type === targetType && r.target_id === targetId,
  );
  return (
    <div className="react">
      {REACTIONS.map((r) => {
        const count = rows.filter((x) => x.emoji === r.key).length;
        const mine = rows.some((x) => x.emoji === r.key && x.user_id === userId);
        return (
          <button
            key={r.key}
            type="button"
            className={mine ? "on" : ""}
            aria-pressed={mine}
            aria-label={r.label}
            title={r.label}
            onClick={() => onToggle(targetType, targetId, r.key)}
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              fill={r.filled ? "currentColor" : "none"}
              stroke={r.filled ? "none" : "currentColor"}
            >
              {r.icon}
            </svg>
            {count > 0 && <span className="rc">{count}</span>}
          </button>
        );
      })}
    </div>
  );
}

function Stars({ value, size = 18 }: { value: number; size?: number }) {
  const full = Math.round(value);
  return (
    <span
      className="stars"
      style={{ fontSize: size }}
      role="img"
      aria-label={`${value} จาก 5 ดาว`}
    >
      <span className="on">{"★".repeat(full)}</span>
      <span className="off">{"☆".repeat(5 - full)}</span>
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

function wasEdited(r: { created_at: string; updated_at: string }) {
  return r.updated_at !== r.created_at;
}

export function BookDetail({
  book,
  user,
  isAdmin,
  nav,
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
  const [editId, setEditId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comments, setComments] = useState<
    Record<string, ReviewCommentWithAuthor[]>
  >({});
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [openComments, setOpenComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentBusy, setCommentBusy] = useState<string | null>(null);
  const [synOpen, setSynOpen] = useState(false);
  const [mTagsOpen, setMTagsOpen] = useState(false);
  const [tab, setTab] = useState<"syn" | "rev" | "mine">("syn");
  const [slide, setSlide] = useState<{
    dir: 1 | -1;
    phase: "out" | "in";
  } | null>(null);
  const [nudge, setNudge] = useState<1 | -1 | 0>(0);
  const swipeRef = useRef<{
    id: number;
    x: number;
    y: number;
    decided: boolean;
    horiz: boolean;
  } | null>(null);

  const open = book !== null;

  // Arrow keys page through the shelf while the dialog is open
  // (ignored while typing in a field).
  useEffect(() => {
    if (!open || !nav) return;
    const n = nav;
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      )
        return;
      if (e.key === "ArrowLeft") n.go(-1);
      else if (e.key === "ArrowRight") n.go(1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, nav]);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const loadSocial = useCallback(async (reviewIds: string[]) => {
    if (reviewIds.length === 0) {
      setComments({});
      setReactions([]);
      return;
    }
    const supabase = createClient();
    const { data: cData, error: cErr } = await supabase
      .from("review_comments")
      .select("*, profiles(display_name)")
      .in("review_id", reviewIds)
      .order("created_at", { ascending: true });
    if (cErr) return;
    const cmts = (cData ?? []).map(
      (c: ReviewCommentWithAuthor & {
        profiles?: { display_name: string } | { display_name: string }[];
      }) => ({
        ...c,
        author_name:
          (Array.isArray(c.profiles)
            ? c.profiles[0]?.display_name
            : c.profiles?.display_name) || "ไม่ระบุชื่อ",
      }),
    ) as ReviewCommentWithAuthor[];
    const byReview: Record<string, ReviewCommentWithAuthor[]> = {};
    for (const c of cmts) (byReview[c.review_id] ??= []).push(c);
    setComments(byReview);
    const ids = [...reviewIds, ...cmts.map((c) => c.id)];
    const { data: rData } = await supabase
      .from("reactions")
      .select("*")
      .in("target_id", ids);
    setReactions((rData ?? []) as Reaction[]);
  }, []);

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
    void loadSocial(rows.map((r) => r.id));
  }, [book, user?.id, loadSocial]);

  useEffect(() => {
    setReviews([]);
    setMyReview(null);
    setEditId(null);
    setError(null);
    setRating(0);
    setBody("");
    setComments({});
    setReactions([]);
    setOpenComments({});
    setCommentDrafts({});
    setSynOpen(false);
    setMTagsOpen(false);
    void loadReviews();
  }, [book?.id, loadReviews]);

  if (!book) {
    return <dialog ref={dialogRef} className="pg" aria-label="รายละเอียดหนังสือ" />;
  }

  const avg = book.avg_rating;
  const count = book.review_count ?? 0;
  const hasCover = !!book.cover_url;
  const myComments = user
    ? Object.entries(comments).flatMap(([rid, list]) =>
        list
          .filter((c) => c.user_id === user.id)
          .map((c) => ({
            c,
            review: reviews.find((r) => r.id === rid) ?? null,
          })),
      )
    : [];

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
      const { error: err } = await supabase.from("reviews").insert({
        book_id: book.id,
        user_id: user!.id,
        rating,
        body: parsed.data,
      });
      if (err) throw err;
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

  async function saveEdit(reviewId: string) {
    if (!book) return;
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
    const { error: err } = await supabase
      .from("reviews")
      .update({ rating, body: parsed.data })
      .eq("id", reviewId);
    setBusy(false);
    if (err) {
      setError("บันทึกรีวิวไม่สำเร็จ กรุณาลองใหม่");
      return;
    }
    setEditId(null);
    setBody("");
    setRating(0);
    await loadReviews();
    onBooksChanged();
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

  function toggleComments(id: string) {
    setOpenComments((o) => ({ ...o, [id]: !o[id] }));
  }

  async function submitComment(reviewId: string, e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    const text = (commentDrafts[reviewId] ?? "").trim();
    if (!text || text.length > 1000) return;
    setCommentBusy(reviewId);
    const supabase = createClient();
    const { error: err } = await supabase.from("review_comments").insert({
      review_id: reviewId,
      user_id: user.id,
      body: text,
    });
    setCommentBusy(null);
    if (err) {
      setError("ส่งคอมเมนต์ไม่สำเร็จ");
      return;
    }
    setCommentDrafts((d) => ({ ...d, [reviewId]: "" }));
    await loadReviews();
  }

  async function deleteComment(c: ReviewCommentWithAuthor) {
    if (!window.confirm("ลบคอมเมนต์นี้?")) return;
    const supabase = createClient();
    const { error: err } = await supabase
      .from("review_comments")
      .delete()
      .eq("id", c.id);
    if (err) {
      setError("ลบคอมเมนต์ไม่สำเร็จ");
      return;
    }
    await loadReviews();
  }

  async function toggleReaction(
    targetType: ReactionTarget,
    targetId: string,
    emoji: string,
  ) {
    if (!user) {
      onOpenAuth();
      return;
    }
    const supabase = createClient();
    const existing = reactions.find(
      (r) =>
        r.target_type === targetType &&
        r.target_id === targetId &&
        r.user_id === user.id &&
        r.emoji === emoji,
    );
    if (existing) {
      await supabase.from("reactions").delete().eq("id", existing.id);
    } else {
      await supabase.from("reactions").insert({
        target_type: targetType,
        target_id: targetId,
        user_id: user.id,
        emoji,
      });
    }
    await loadReviews();
  }

  function hScrollable(el: HTMLElement, root: HTMLElement) {
    let n: HTMLElement | null = el;
    while (n && n !== root) {
      const ox = getComputedStyle(n).overflowX;
      if (
        (ox === "auto" || ox === "scroll") &&
        n.scrollWidth > n.clientWidth + 1
      )
        return true;
      n = n.parentElement;
    }
    return false;
  }

  function swipeDown(e: React.PointerEvent<HTMLDivElement>) {
    swipeRef.current = null;
    if (e.pointerType === "mouse" || !nav) return;
    if (!window.matchMedia("(max-width: 720px)").matches) return;
    const t = e.target as HTMLElement;
    if (t.closest("textarea,input,select,[contenteditable=true]")) return;
    if (hScrollable(t, e.currentTarget)) return;
    swipeRef.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      decided: false,
      horiz: false,
    };
  }

  function swipeMove(e: React.PointerEvent<HTMLDivElement>) {
    const s = swipeRef.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (!s.decided) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      s.decided = true;
      s.horiz = Math.abs(dx) > Math.abs(dy) * 1.5;
    }
  }

  function swipeUp(e: React.PointerEvent<HTMLDivElement>) {
    const s = swipeRef.current;
    swipeRef.current = null;
    if (!s || s.id !== e.pointerId || !s.decided || !s.horiz || !nav) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) < 60) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    const dir: 1 | -1 = dx < 0 ? 1 : -1;
    const ok = dir === 1 ? nav.next : nav.prev;
    if (!ok) {
      setNudge(dir);
      window.setTimeout(() => setNudge(0), 240);
      return;
    }
    if (slide) {
      nav.go(dir);
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      nav.go(dir);
      return;
    }
    setSlide({ dir, phase: "out" });
    window.setTimeout(() => {
      nav.go(dir);
      setSlide({ dir, phase: "in" });
      window.setTimeout(() => setSlide(null), 140);
    }, 100);
  }

  function reviewSocial(reviewId: string, showBar = true) {
    const list = comments[reviewId] ?? [];
    const open = !!openComments[reviewId];
    return (
      <div className="rev-social">
        {showBar && (
          <ReactionBar
            targetType="review"
            targetId={reviewId}
            reactions={reactions}
            userId={user?.id ?? null}
            onToggle={toggleReaction}
          />
        )}
        <button
          type="button"
          className="cmt-toggle"
          onClick={() => toggleComments(reviewId)}
        >
          คอมเมนต์{list.length > 0 ? ` (${list.length})` : ""}
        </button>
        {open && (
          <div className="cmt-list">
            {list.map((c) => (
              <div className="cmt" key={c.id}
              >
                <div className="cmt-meta">
                  <b>{c.author_name}</b>
                  <span>
                    {fmtDate(c.created_at)}
                    {wasEdited(c) && " · แก้ไขแล้ว"}
                  </span>
                  {(user?.id === c.user_id || isAdmin) && (
                    <button
                      type="button"
                      className="cmt-del"
                      onClick={() => deleteComment(c)}
                    >
                      ลบ
                    </button>
                  )}
                </div>
                <p className="cmt-body">{c.body}</p>
                <ReactionBar
                  targetType="comment"
                  targetId={c.id}
                  reactions={reactions}
                  userId={user?.id ?? null}
                  onToggle={toggleReaction}
                />
              </div>
            ))}
            {list.length === 0 && (
              <p className="note" style={{ margin: "4px 0" }}>
                ยังไม่มีคอมเมนต์
              </p>
            )}
            {user ? (
              editId === reviewId ? null : (
              <form
                className="cmt-form"
                onSubmit={(e) => submitComment(reviewId, e)}
              >
                <textarea
                  value={commentDrafts[reviewId] ?? ""}
                  onChange={(e) =>
                    setCommentDrafts((d) => ({ ...d, [reviewId]: e.target.value }))
                  }
                  rows={2}
                  maxLength={1000}
                  placeholder="เขียนคอมเมนต์…"
                  aria-label="คอมเมนต์"
                  required
                />
                <button
                  className="btn on"
                  disabled={
                    commentBusy === reviewId ||
                    !(commentDrafts[reviewId] ?? "").trim()
                  }
                >
                  ส่ง
                </button>
              </form>
              )
            ) : (
              <button
                type="button"
                className="btn rev-cta"
                onClick={onOpenAuth}
              >
                เข้าสู่ระบบเพื่อแสดงความคิดเห็น
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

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
      {nav && (
        <>
          <button
            type="button"
            className="pg-nav prev"
            disabled={!nav.prev}
            onClick={() => nav.go(-1)}
            aria-label="เล่มก่อนหน้า"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <button
            type="button"
            className="pg-nav next"
            disabled={!nav.next}
            onClick={() => nav.go(1)}
            aria-label="เล่มถัดไป"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
        </>
      )}
      <div
        className={`detail${
          slide
            ? ` sl-${slide.phase}-${slide.dir === 1 ? "next" : "prev"}`
            : nudge
              ? ` ng-${nudge === 1 ? "next" : "prev"}`
              : ""
        }`}
        onPointerDown={swipeDown}
        onPointerMove={swipeMove}
        onPointerUp={swipeUp}
        onPointerCancel={() => {
          swipeRef.current = null;
        }}
      >
        <button
          type="button"
          className="btn x"
          onClick={onClose}
          aria-label="ปิด"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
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
          <div className="hd pcv-info">
            {book.category && <span className="cat-chip">{book.category}</span>}
            <h2>{book.title}</h2>
            <p className="by">{book.author ?? "ไม่ระบุผู้แต่ง"}</p>
            {(book.tags ?? []).length > 0 && (
              <div className="hd-tags">
                {(mTagsOpen ? book.tags : book.tags.slice(0, 2)).map((t) => (
                  <span key={t} className="tag-chip">
                    {t}
                  </span>
                ))}
                {book.tags.length > 2 && (
                  <button
                    type="button"
                    className={`tag-more${mTagsOpen ? " open" : ""}`}
                    onClick={() => setMTagsOpen((o) => !o)}
                  >
                    {mTagsOpen ? "ย่อ" : `+${book.tags.length - 2}`}
                  </button>
                )}
              </div>
            )}
            <div className="hd-rate">
              <Stars value={avg ?? 0} size={13} />
              <span className="hd-avg">
                {avg != null ? `${Number(avg).toFixed(1)} / 5` : "-"}
              </span>
              <span className="note">
                {count > 0 ? `${count} รีวิว` : "ยังไม่มีรีวิว"}
              </span>
            </div>
          </div>
          <div className="pcv-buy">
            <div className="pcv-price">
              <span className="pcv-price-l">ราคา</span>
              <p className="pcv-price-v">
                {book.price != null ? (
                  <>
                    <b>{Number(book.price).toLocaleString("th-TH")}</b>
                    <span>บาท</span>
                  </>
                ) : (
                  <b>-</b>
                )}
              </p>
            </div>
            {book.sources.length > 0 ? (
              book.sources.map((s: BookSource) =>
                s.url ? (
                  <a
                    key={s.id}
                    className="src-link"
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <svg
                      className="src-bag"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path d="M5.5 8h13l1.2 12.2a1 1 0 0 1-1 1.1H5.3a1 1 0 0 1-1-1.1L5.5 8z" />
                      <path d="M9 10V6.5a3 3 0 0 1 6 0V10" />
                    </svg>
                    <span className="src-txt">{s.label}</span>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M15 3h6v6" />
                      <path d="M10 14 21 3" />
                      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                    </svg>
                  </a>
                ) : (
                  <span key={s.id} className="src-plain">
                    {s.label}
                  </span>
                ),
              )
            ) : (
              <span className="src-plain">-</span>
            )}
          </div>
          <svg
            className="pcv-grass"
            viewBox="0 0 190 22"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path d="M0 22V14L8 4L14 16L24 1L32 17L42 6L52 18L60 3L70 16L80 5L90 18L100 2L110 15L120 6L130 18L140 3L150 16L160 5L170 17L180 4L190 14V22Z" />
          </svg>
        </div>
        <div className="body">
          <div className="hd">
            {book.category && <span className="cat-chip">{book.category}</span>}
            <h2>{book.title}</h2>
            <p className="by">{book.author ?? "ไม่ระบุผู้แต่ง"}</p>
            {(book.tags ?? []).length > 0 && (
              <div className="hd-tags">
                {book.tags.map((t) => (
                  <span key={t} className="tag-chip">
                    {t}
                  </span>
                ))}
              </div>
            )}
            <div className="hd-rate">
              <Stars value={avg ?? 0} size={16} />
              <span className="hd-avg">
                {avg != null ? `${Number(avg).toFixed(1)} / 5` : "-"}
              </span>
              <span className="note">
                {count > 0 ? `${count} รีวิว` : "ยังไม่มีรีวิว"}
              </span>
            </div>
          </div>
          <dl className="facts">
            <div>
              <dt>สำนักพิมพ์</dt>
              <dd>{book.publisher || "-"}</dd>
            </div>
            <div>
              <dt>รูปแบบ</dt>
              <dd>{FORMAT_LABEL[book.format] ?? book.format}</dd>
            </div>
            <div>
              <dt>ปีที่ออก</dt>
              <dd>{book.year ? book.year + 543 : "-"}</dd>
            </div>
          </dl>
          <div className="dtabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "syn"}
              className={tab === "syn" ? "on" : ""}
              onClick={() => setTab("syn")}
            >
              เรื่องย่อ
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "rev"}
              className={tab === "rev" ? "on" : ""}
              onClick={() => setTab("rev")}
            >
              รีวิว{count > 0 ? ` (${count})` : ""}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "mine"}
              className={tab === "mine" ? "on" : ""}
              onClick={() => setTab("mine")}
            >
              ของฉัน
            </button>
          </div>
          <div className="tab-scroll">
          {tab === "syn" && (
          <div className="cols">
            {book.synopsis ? (
              <>
                <p className={synOpen ? "" : "syn-clamp"}>
                  {book.synopsis}
                </p>
                {book.synopsis.length > 220 && (
                  <button
                    type="button"
                    className="syn-toggle"
                    onClick={() => setSynOpen((o) => !o)}
                  >
                    {synOpen ? "ย่อ" : "อ่านเพิ่มเติม"}
                  </button>
                )}
              </>
            ) : (
              <p>ยังไม่มีเรื่องย่อ</p>
            )}
          </div>
          )}
          {tab === "rev" && (
          <div className="cols">
            {error && (
              <p className="err" role="alert">
                {error}
              </p>
            )}
            <div className="rev-list">
              {reviews.length === 0 && (
                <div className="rev-empty">
                  <span className="rev-empty-ic" aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                      <path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1z" />
                    </svg>
                  </span>
                  <span className="rev-empty-txt">
                    <b>ยังไม่มีรีวิว</b>
                    <span>เป็นคนแรกที่รีวิวเล่มนี้</span>
                  </span>
                  {!user && (
                    <button
                      type="button"
                      className="btn rev-cta"
                      onClick={onOpenAuth}
                    >
                      เข้าสู่ระบบเพื่อเขียนรีวิว
                    </button>
                  )}
                </div>
              )}
              {reviews.map((r) => (
                <article className="rev" key={r.id}>
                  {myReview &&
                    r.id === myReview.id &&
                    editId !== r.id && (
                    <button
                      type="button"
                      className="rev-edit"
                      aria-label="แก้ไขรีวิว"
                      title="แก้ไขรีวิว"
                      onClick={() => {
                        setEditId(r.id);
                        setRating(r.rating);
                        setBody(r.body);
                      }}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                        <path d="m15 5 4 4" />
                      </svg>
                    </button>
                  )}
                  <div className="meta">
                    <b>{r.author_name}</b>
                    {editId === r.id ? (
                      <span className="rev-edit-stars" role="radiogroup" aria-label="คะแนน">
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
                      </span>
                    ) : (
                      <Stars value={r.rating} size={14} />
                    )}
                    <span>
                      {fmtDate(r.created_at)}
                      {wasEdited(r) && " · แก้ไขแล้ว"}
                    </span>
                  </div>
                  {editId === r.id ? (
                    <div className="rev-inline">
                      <textarea
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                        rows={4}
                        minLength={10}
                        maxLength={2000}
                        aria-label="เนื้อหารีวิว"
                        autoFocus
                      />
                      <div className="rev-edit-foot">
                        {body.length > 0 && body.length < 10 && (
                          <span className="warn">ต้องมีอย่างน้อย 10 ตัวอักษร</span>
                        )}
                        <ReactionBar
                          targetType="review"
                          targetId={r.id}
                          reactions={reactions}
                          userId={user?.id ?? null}
                          onToggle={toggleReaction}
                        />
                        <span className="count">{body.length} / 2000</span>
                        <button
                          type="button"
                          className="btn"
                          onClick={() => {
                            setEditId(null);
                            setRating(0);
                            setBody("");
                          }}
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="button"
                          className="btn on"
                          disabled={
                            busy || rating === 0 || body.trim().length < 10
                          }
                          onClick={() => saveEdit(r.id)}
                        >
                          {busy ? "กำลังบันทึก…" : "บันทึก"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p style={{ margin: "6px 0 0", fontFamily: "var(--sans)", fontSize: 15, lineHeight: 1.7 }}>
                      {r.body}
                    </p>
                  )}
                  {editId === r.id
                    ? reviewSocial(r.id, false)
                    : reviewSocial(r.id)}
                </article>
              ))}
            </div>

            {user ? (
              !myReview ? (
                <form className="rev-form" onSubmit={submitReview}>
                  <div className="stars-row">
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
                    <span className={rating > 0 ? "rate-tag" : "rate-tag mute"}>
                      {rating > 0 ? RATING_LABEL[rating] : "เลือกคะแนน"}
                    </span>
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
                  <div className="rev-meta">
                    {body.length > 0 && body.length < 10 && (
                      <span className="warn">ต้องมีอย่างน้อย 10 ตัวอักษร</span>
                    )}
                    <span className="count">{body.length} / 2000</span>
                  </div>
                  <div className="row">
                    <button
                      className="btn on"
                      disabled={
                        busy || rating === 0 || body.trim().length < 10
                      }
                    >
                      {busy ? "กำลังส่ง…" : "ส่งรีวิว"}
                    </button>
                  </div>
                </form>
              ) : null
            ) : reviews.length > 0 ? (
              <p className="note">
                <button
                  type="button"
                  className="btn rev-cta"
                  onClick={onOpenAuth}
                >
                  เข้าสู่ระบบเพื่อเขียนรีวิว
                </button>
              </p>
            ) : null}
          </div>
          )}
          {tab === "mine" && (
          <div className="cols">
            {!user ? (
              <p className="note">
                <button
                  type="button"
                  className="btn rev-cta"
                  onClick={onOpenAuth}
                >
                  เข้าสู่ระบบเพื่อดูรีวิวและคอมเมนต์ของคุณ
                </button>
              </p>
            ) : (
              <>
                <h3>รีวิวของฉัน</h3>
                {myReview ? (
                  <div className="rev">
                    <div className="meta">
                      <b>รีวิวของคุณ</b>
                      <Stars value={myReview.rating} size={14} />
                      <span>
                        {fmtDate(myReview.updated_at)}
                        {wasEdited(myReview) && " · แก้ไขแล้ว"}
                      </span>
                    </div>
                    <p
                      style={{
                        margin: "6px 0 0",
                        fontFamily: "var(--sans)",
                        fontSize: 15,
                        lineHeight: 1.7,
                      }}
                    >
                      {myReview.body}
                    </p>
                    <div className="row">
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          setEditId(myReview.id);
                          setRating(myReview.rating);
                          setBody(myReview.body);
                          setTab("rev");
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
                  <p className="note">
                    ยังไม่ได้เขียนรีวิว{" "}
                    <button
                      type="button"
                      className="btn rev-cta"
                      onClick={() => setTab("rev")}
                    >
                      ไปเขียนรีวิว
                    </button>
                  </p>
                )}

                <h3 style={{ marginTop: 22 }}>คอมเมนต์ของฉัน</h3>
                {myComments.length === 0 ? (
                  <p className="note">ยังไม่มีคอมเมนต์ในเล่มนี้</p>
                ) : (
                  myComments.map(({ c, review }) => (
                    <div className="cmt" key={c.id} style={{ marginTop: 10 }}>
                      <div className="cmt-meta">
                        <b>{c.author_name}</b>
                        <span>
                          {fmtDate(c.created_at)}
                          {wasEdited(c) && " · แก้ไขแล้ว"}
                        </span>
                        <button
                          type="button"
                          className="cmt-del"
                          onClick={() => deleteComment(c)}
                        >
                          ลบ
                        </button>
                      </div>
                      {review && (
                        <p
                          className="note"
                          style={{ margin: "2px 0 4px" }}
                        >
                          ในรีวิวของ {review.author_name}
                        </p>
                      )}
                      <p className="cmt-body">{c.body}</p>
                      <ReactionBar
                        targetType="comment"
                        targetId={c.id}
                        reactions={reactions}
                        userId={user.id}
                        onToggle={toggleReaction}
                      />
                    </div>
                  ))
                )}
              </>
            )}
          </div>
          )}
          </div>

          {isAdmin && (
            <div className="acts">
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
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
