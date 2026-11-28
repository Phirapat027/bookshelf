"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type {
  BookFormat,
  BookWithMeta,
} from "@/lib/supabase/database.types";
import { AuthDialog } from "@/components/AuthDialog";
import { BookDetail } from "@/components/BookDetail";
import { BookForm } from "@/components/BookForm";
import { BOOK_CATEGORIES } from "@/lib/categories";

interface Props {
  initialBooks: BookWithMeta[];
}

const FORMAT_LABEL: Record<BookFormat, string> = {
  ebook: "e-book",
  print: "หนังสือเล่ม",
  both: "ทั้งสองแบบ",
  website: "website",
};
const SPINE_BADGE: Record<BookFormat, string> = {
  ebook: "E",
  print: "เล่ม",
  both: "E+",
  website: "เว็บ",
};

const COVER_ASPECT_FALLBACK = 2 / 3;

function coverAspect(
  book: BookWithMeta,
  measured: Record<string, number>,
): number {
  return (
    measured[book.id] ??
    (book.cover_width && book.cover_height
      ? book.cover_width / book.cover_height
      : COVER_ASPECT_FALLBACK)
  );
}

function cardSize(
  book: BookWithMeta,
  measured: Record<string, number>,
): { w: number; ar: number; coverH: number } {
  const ar = coverAspect(book, measured);
  const w = Math.min(300, Math.max(200, 410 * ar));
  return { w, ar, coverH: w / ar };
}

export function Bookshelf({ initialBooks }: Props) {
  const router = useRouter();
  const [books, setBooks] = useState(initialBooks);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [cat, setCat] = useState("ทั้งหมด");
  const [fmt, setFmt] = useState<BookFormat | "ทั้งหมด">("ทั้งหมด");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailBook, setDetailBook] = useState<BookWithMeta | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingBook, setEditingBook] = useState<BookWithMeta | null>(null);
  const [user, setUser] = useState<{ id: string; name: string } | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loadedCovers, setLoadedCovers] = useState<Set<string>>(new Set());
  const [failedCovers, setFailedCovers] = useState<Set<string>>(new Set());
  const [coverAr, setCoverAr] = useState<Record<string, number>>({});
  const [acctOpen, setAcctOpen] = useState(false);
  const [infoBook, setInfoBook] = useState<BookWithMeta | null>(null);
  const [infoFade, setInfoFade] = useState(false);
  const [infoPos, setInfoPos] = useState<{ left: number; top: number } | null>(
    null,
  );
  const shelfRef = useRef<HTMLDivElement>(null);

  // Sync when server refetches (router.refresh after mutations).
  useEffect(() => setBooks(initialBooks), [initialBooks]);

  // Debounce search ~200ms.
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim().toLowerCase()), 200);
    return () => clearTimeout(t);
  }, [query]);

  // Auth state — never reloads the page; selection is preserved.
  useEffect(() => {
    const supabase = createClient();
    let mounted = true;

    async function applyUser(id: string | null) {
      if (!mounted) return;
      if (!id) {
        setUser(null);
        setIsAdmin(false);
        return;
      }
      const [{ data: prof }, { data: admin }] = await Promise.all([
        supabase
          .from("profiles")
          .select("display_name")
          .eq("id", id)
          .maybeSingle(),
        supabase.rpc("is_admin"),
      ]);
      if (!mounted) return;
      setUser({ id, name: prof?.display_name || "สมาชิก" });
      setIsAdmin(admin === true);
    }

    supabase.auth.getUser().then(({ data }) => applyUser(data.user?.id ?? null));
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      void applyUser(session?.user.id ?? null);
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const visible = useMemo(() => {
    return books.filter((b) => {
      if (cat !== "ทั้งหมด" && b.category !== cat) return false;
      if (fmt !== "ทั้งหมด") {
        const match =
          fmt === "ebook"
            ? b.format === "ebook" || b.format === "both"
            : fmt === "print"
              ? b.format === "print" || b.format === "both"
              : b.format === "website";
        if (!match) return false;
      }
      if (debounced) {
        const hay = `${b.title} ${b.author ?? ""} ${b.publisher ?? ""}`.toLowerCase();
        if (!hay.includes(debounced)) return false;
      }
      return true;
    });
  }, [books, cat, fmt, debounced]);

  // Close account menu on outside click.
  useEffect(() => {
    if (!acctOpen) return;
    function onDoc(e: MouseEvent) {
      if (!(e.target as HTMLElement).closest(".acct")) setAcctOpen(false);
    }
    document.addEventListener("click", onDoc);
    return () => document.removeEventListener("click", onDoc);
  }, [acctOpen]);

  // Center the first book on initial load.
  const didCenter = useRef(false);
  useEffect(() => {
    if (didCenter.current || visible.length === 0) return;
    didCenter.current = true;
    requestAnimationFrame(() => {
      shelfRef.current
        ?.querySelector(".book")
        ?.scrollIntoView({ inline: "center", block: "nearest" });
    });
  }, [visible]);

  // Clear selection if it left the visible set.
  useEffect(() => {
    if (selectedId && !visible.some((b) => b.id === selectedId)) {
      setSelectedId(null);
    }
  }, [visible, selectedId]);

  const selectedIndex = visible.findIndex((b) => b.id === selectedId);

  const pick = useCallback((id: string) => {
    setSelectedId(id);
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const center = () => {
      const el = shelfRef.current?.querySelector<HTMLElement>(
        `.book[data-id="${id}"]`,
      );
      el?.scrollIntoView({
        inline: "center",
        block: "nearest",
        behavior: reduced ? "auto" : "smooth",
      });
    };
    // rAF so layout settles after width/margin transition starts.
    requestAnimationFrame(center);
    setTimeout(center, 380);
  }, []);

  const moveSelection = useCallback(
    (dir: 1 | -1) => {
      if (visible.length === 0) return;
      const idx = selectedIndex === -1 ? (dir === 1 ? -1 : 0) : selectedIndex;
      const next = visible[idx + dir];
      if (next) pick(next.id);
    },
    [visible, selectedIndex, pick],
  );

  // Keyboard: arrows move the pulled book; Enter opens it (native button).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, dialog")) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        moveSelection(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        moveSelection(1);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moveSelection]);

  // Fade-swap the floating info when the selected book changes.
  useEffect(() => {
    const b = visible.find((x) => x.id === selectedId) ?? null;
    if (!b) {
      setInfoBook(null);
      setInfoPos(null);
      return;
    }
    if (infoBook?.id === b.id) return;
    setInfoFade(true);
    const t = setTimeout(() => {
      setInfoBook(b);
      setInfoFade(false);
    }, 160);
    return () => clearTimeout(t);
  }, [selectedId, visible, infoBook]);

  // Measure the spot below the pulled book (re-run after width transitions).
  useEffect(() => {
    if (!shelfRef.current || !selectedId) {
      setInfoPos(null);
      return;
    }
    function measure() {
      const el = shelfRef.current?.querySelector<HTMLElement>(
        `.book[data-id="${selectedId}"]`,
      );
      const shelf = shelfRef.current;
      const sr = shelf?.getBoundingClientRect();
      if (el && shelf && sr) {
        const r = el.getBoundingClientRect();
        setInfoPos({
          left: r.left + r.width / 2 - sr.left + shelf.scrollLeft,
          top: r.bottom - sr.top + 16,
        });
      }
    }
    measure();
    const raf = requestAnimationFrame(measure);
    const t = setTimeout(measure, 700);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
      window.removeEventListener("resize", measure);
    };
  }, [selectedId, visible, coverAr]);

  // Preload covers of neighbors (±2) around the selected book.
  useEffect(() => {
    if (selectedIndex === -1) return;
    for (const b of visible.slice(
      Math.max(0, selectedIndex - 2),
      selectedIndex + 3,
    )) {
      if (b.cover_url) {
        const img = new window.Image();
        img.src = b.cover_url;
      }
    }
  }, [visible, selectedIndex]);

  function refresh() {
    router.refresh();
  }

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
  }

  const detailBookMeta = detailBook
    ? books.find((b) => b.id === detailBook.id) ?? detailBook
    : null;

  return (
    <>
      <header>
        <div className="wrap">
          <div className="hd-top">
            <h1 className="logo">
              <Link href="/" className="logo-link">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="2.5" y="8" width="5.5" height="13" rx="1" />
                  <rect x="9.25" y="5" width="5.5" height="16" rx="1" />
                  <rect x="16" y="10" width="5.5" height="11" rx="1" />
                </svg>
                Dokyah
              </Link>
            </h1>
            <div className="hd-tools">
              <div className="sb">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-4-4" />
                </svg>
                <input
                  type="search"
                  placeholder="ค้นหาชื่อเรื่อง ผู้แต่ง หรือสำนักพิมพ์"
                  aria-label="ค้นหา"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <select
                className="flt"
                value={cat}
                onChange={(e) => setCat(e.target.value)}
                aria-label="หมวดหมู่"
              >
                <option value="ทั้งหมด">ทั้งหมด</option>
                {BOOK_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                className="flt"
                value={fmt}
                onChange={(e) =>
                  setFmt(e.target.value as BookFormat | "ทั้งหมด")
                }
                aria-label="รูปแบบ"
              >
                <option value="ทั้งหมด">ทั้งหมด</option>
                {(["ebook", "print", "website"] as const).map((f) => (
                  <option key={f} value={f}>
                    {FORMAT_LABEL[f]}
                  </option>
                ))}
              </select>
            </div>
            <div className="hd-acct">
              {user ? (
                <div className="acct">
                  <button
                    type="button"
                    className="acct-btn"
                    aria-haspopup="menu"
                    aria-expanded={acctOpen}
                    onClick={() => setAcctOpen((o) => !o)}
                  >
                    <span className="avatar" aria-hidden="true">
                      {user.name.trim().charAt(0).toUpperCase()}
                    </span>
                    <span className="acct-txt">
                      <b>{user.name}</b>
                    </span>
                  </button>
                  {acctOpen && (
                    <div className="acct-menu" role="menu">
                      {isAdmin && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAcctOpen(false);
                            setEditingBook(null);
                            setFormOpen(true);
                          }}
                        >
                          เพิ่มหนังสือ
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAcctOpen(false);
                          signOut();
                        }}
                      >
                        ออกจากระบบ
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  className="btn signin-btn"
                  onClick={() => setAuthOpen(true)}
                >
                  เข้าสู่ระบบ
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="hd-sep" aria-hidden="true" />
        <div className="wrap">
          <p className="hd-count">{visible.length} รายการ</p>
        </div>
      </header>

      <div
        className="shelf"
        ref={shelfRef}
        role="listbox"
        aria-label="ชั้นหนังสือ"
        onClick={(e) => {
          if (!(e.target as HTMLElement).closest(".book")) {
            setSelectedId(null);
          }
        }}
      >
        {visible.length === 0 ? (
          <p className="empty">
            ไม่พบหนังสือที่ตรงกับตัวกรอง ลองเลือก “ทั้งหมด” หรือล้างคำค้นหา
          </p>
        ) : (
          visible.map((b, i) => {
            const on = b.id === selectedId;
            const side =
              !on && selectedIndex !== -1
                ? i < selectedIndex
                  ? "l"
                  : "r"
                : "";
            const hasCover = !!b.cover_url && !failedCovers.has(b.id);
            const coverReady = hasCover && loadedCovers.has(b.id);
            const bg = b.dominant_color ?? "var(--card)";
            const fg = b.text_color ?? "var(--ink)";
            const size = cardSize(b, coverAr);
            return (
              <button
                key={b.id}
                type="button"
                role="option"
                aria-selected={on}
                aria-label={b.title}
                data-id={b.id}
                className={`book ${on ? "on" : ""} ${side} ${
                  hasCover && !coverReady ? "skel" : ""
                }`}
                style={
                  {
                    "--bg": bg,
                    "--fg": fg,
                    "--selw": `${size.w}px`,
                    "--selh": `${size.coverH}px`,
                    "--ar": size.ar,
                  } as React.CSSProperties
                }
                onClick={() => {
                  if (b.id === selectedId) {
                    setDetailBook(b);
                  } else {
                    pick(b.id);
                  }
                }}
              >
                {/* Spine */}
                <span className="sp" aria-hidden="true">
                  {hasCover ? (
                    <Image
                      src={b.cover_url!}
                      alt=""
                      width={40}
                      height={60}
                      className="strip"
                      unoptimized
                    />
                  ) : (
                    <span className="spine-fallback">ไม่มีภาพปก</span>
                  )}
                  <b>{b.title}</b>
                  <i>{SPINE_BADGE[b.format]}</i>
                </span>
                {/* Pulled-out cover */}
                <span className="cv">
                  {hasCover ? (
                    <Image
                      src={b.cover_url!}
                      alt={`ปกหนังสือ ${b.title}`}
                      width={Math.round(size.w * 3)}
                      height={Math.round(size.coverH * 3)}
                      sizes={`${Math.round(size.w)}px`}
                      unoptimized
                      className="cover-img"
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        if (img.naturalWidth && img.naturalHeight) {
                          const ar = img.naturalWidth / img.naturalHeight;
                          setCoverAr((s) =>
                            s[b.id] === ar ? s : { ...s, [b.id]: ar },
                          );
                        }
                        setLoadedCovers((s) => new Set(s).add(b.id));
                      }}
                      onError={() =>
                        setFailedCovers((s) => new Set(s).add(b.id))
                      }
                    />
                  ) : (
                    <span className="cv-fallback">
                      <b>{b.title}</b>
                      <small>{b.author ?? ""}</small>
                      <em>{b.publisher ?? ""}</em>
                      <span className="nocover-tag" style={{ position: "static" }}>
                        ไม่มีภาพปก
                      </span>
                    </span>
                  )}
                </span>
              </button>
            );
          })
        )}
        {infoBook && infoPos && (
          <div
            className="info"
            style={{
              left: infoPos.left,
              top: infoPos.top,
              opacity: infoFade ? 0 : 1,
            }}
            aria-live="polite"
            aria-atomic="true"
          >
            <h2>{infoBook.title}</h2>
            <p className="author">{infoBook.author ?? "ไม่ระบุผู้แต่ง"}</p>
            <p className="meta">
              {[infoBook.category, infoBook.year]
                .filter(Boolean)
                .join(" / ") || "-"}
            </p>
          </div>
        )}
      </div>

      <BookDetail
        book={detailBookMeta}
        user={user}
        isAdmin={isAdmin}
        onClose={() => setDetailBook(null)}
        onBooksChanged={refresh}
        onOpenAuth={() => setAuthOpen(true)}
        onEditBook={(b) => {
          setDetailBook(null);
          setEditingBook(b);
          setFormOpen(true);
        }}
      />
      <AuthDialog
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthed={refresh}
      />
      {isAdmin && (
        <BookForm
          open={formOpen}
          onClose={() => {
            setFormOpen(false);
            setEditingBook(null);
          }}
          onSaved={refresh}
          book={editingBook}
        />
      )}
    </>
  );
}
