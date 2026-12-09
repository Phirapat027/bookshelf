"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { BookWithMeta } from "@/lib/supabase/database.types";
import { AuthDialog } from "@/components/AuthDialog";
import { BookDetail } from "@/components/BookDetail";
import { BookForm } from "@/components/BookForm";
import { BOOK_CATEGORIES } from "@/lib/categories";
import { textColorFor } from "@/lib/color";

interface Props {
  initialBooks: BookWithMeta[];
}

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

// Cover width cap so the open book still fits narrow screens.
// capH optionally caps the cover height (mobile viewport budget);
// width is derived per-book as capH * aspect so h never exceeds it.
function bookSize(
  book: BookWithMeta,
  measured: Record<string, number>,
  cap: number,
  capH = Number.POSITIVE_INFINITY,
): { w: number; ar: number; h: number } {
  const s = cardSize(book, measured);
  const w = Math.min(s.w, cap, capH * s.ar);
  return { w, ar: s.ar, h: w / s.ar };
}

const useIsoLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

export function Bookshelf({ initialBooks }: Props) {
  const router = useRouter();
  const [books, setBooks] = useState(initialBooks);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [cat, setCat] = useState("ทั้งหมด");
  const [priceMin, setPriceMin] = useState<number | null>(null);
  const [priceMax, setPriceMax] = useState<number | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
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
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [rowOffset, setRowOffset] = useState(0);
  const [panX, setPanXState] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [coverCap, setCoverCap] = useState(300);
  const [coverH, setCoverH] = useState(Number.POSITIVE_INFINITY);
  const shelfRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const centeredOnce = useRef(false);
  const panRef = useRef(0);
  const offsetRef = useRef(0);
  const dragRef = useRef<{
    id: number;
    startX: number;
    startPan: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const prevCoverH = useRef(Number.POSITIVE_INFINITY);
  const wheelTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  offsetRef.current = rowOffset;

  useEffect(() => {
    const dark =
      document.documentElement.dataset.theme === "dark" ||
      (!document.documentElement.dataset.theme &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);
    setTheme(dark ? "dark" : "light");
  }, []);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("dokyah-theme", next);
    } catch {}
    setTheme(next);
  }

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

  // Price filter bounds derived from actual data (books without a price
  // always pass the filter).
  const priceBounds = useMemo(() => {
    let hi = 0;
    for (const b of books) {
      const p = b.price != null ? Number(b.price) : null;
      if (p != null && p > hi) hi = p;
    }
    return { lo: 0, hi: Math.max(100, Math.ceil(hi / 50) * 50) };
  }, [books]);

  const pmin = Math.max(
    Math.min(priceMin ?? priceBounds.lo, priceBounds.hi),
    priceBounds.lo,
  );
  const pmax = Math.min(
    Math.max(priceMax ?? priceBounds.hi, pmin),
    priceBounds.hi,
  );

  const filtersActive =
    cat !== "ทั้งหมด" || priceMin != null || priceMax != null;

  const [sort, setSort] = useState("default");

  const visible = useMemo(() => {
    const list = books.filter((b) => {
      if (cat !== "ทั้งหมด" && b.category !== cat) return false;
      if (b.price != null) {
        const p = Number(b.price);
        if (p < pmin || p > pmax) return false;
      }
      if (debounced) {
        const hay = `${b.title} ${b.author ?? ""} ${b.publisher ?? ""} ${(b.tags ?? []).join(" ")}`.toLowerCase();
        if (!hay.includes(debounced)) return false;
      }
      return true;
    });
    if (sort === "default") return list;
    const byStr = (a: string | null | undefined, b: string | null | undefined) =>
      (a ?? "").localeCompare(b ?? "", "th");
    const hue = (b: (typeof list)[number]) => {
      const hex = b.spine_color ?? b.dominant_color;
      if (!hex || !hex.startsWith("#")) return Infinity;
      const n = parseInt(hex.slice(1), 16);
      if (Number.isNaN(n)) return Infinity;
      const r = ((n >> 16) & 255) / 255;
      const g = ((n >> 8) & 255) / 255;
      const bl = (n & 255) / 255;
      const max = Math.max(r, g, bl);
      const min = Math.min(r, g, bl);
      if (max === min) return Infinity;
      const d = max - min;
      let h =
        max === r
          ? ((g - bl) / d + (g < bl ? 6 : 0))
          : max === g
            ? (bl - r) / d + 2
            : (r - g) / d + 4;
      return h * 60;
    };
    return [...list].sort((a, b) => {
      switch (sort) {
        case "title":
          return byStr(a.title, b.title);
        case "author":
          return (
            Number(a.author == null) - Number(b.author == null) ||
            byStr(a.author, b.author)
          );
        case "year":
          return (b.year ?? -Infinity) - (a.year ?? -Infinity);
        case "price":
          return (
            Number(a.price == null) - Number(b.price == null) ||
            Number(a.price ?? 0) - Number(b.price ?? 0)
          );
        case "spine":
          return hue(a) - hue(b);
        default:
          return 0;
      }
    });
  }, [books, cat, pmin, pmax, debounced, sort]);

  // Close account menu on outside click.
  useEffect(() => {
    if (!acctOpen) return;
    function onDoc(e: MouseEvent) {
      if (!(e.target as HTMLElement).closest(".acct")) setAcctOpen(false);
    }
    document.addEventListener("click", onDoc);
    return () => document.removeEventListener("click", onDoc);
  }, [acctOpen]);

  // Close filter panel on outside click.
  useEffect(() => {
    if (!filtersOpen) return;
    function onDoc(e: MouseEvent) {
      if (!(e.target as HTMLElement).closest(".searchbox"))
        setFiltersOpen(false);
    }
    document.addEventListener("click", onDoc);
    return () => document.removeEventListener("click", onDoc);
  }, [filtersOpen]);

  // Cover width cap follows the viewport so the open book fits narrow screens.
  // On mobile (<=720px) the cover height is instead derived from the
  // remaining viewport height: header + count row + the info block under
  // the shelf + bottom gap + shelf chrome must all fit in 100dvh.
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 720px)");
    function upd() {
      setCoverCap(
        Math.max(200, Math.min(300, Math.round(window.innerWidth * 0.8))),
      );
      if (!mq.matches) {
        setCoverH(Number.POSITIVE_INFINITY);
        return;
      }
      const vv = window.visualViewport;
      const avail = vv ? vv.height : window.innerHeight;
      const headerEl = document.querySelector("header");
      const headerH = headerEl
        ? headerEl.getBoundingClientRect().height
        : 0;
      const sh = shelfRef.current;
      const cs = sh ? getComputedStyle(sh) : null;
      const padTop = cs ? parseFloat(cs.paddingTop) || 0 : 0;
      const padBottom = cs ? parseFloat(cs.paddingBottom) || 0 : 0;
      const bookEl = sh?.querySelector<HTMLElement>(".book");
      let bookExtra = 24;
      if (bookEl) {
        const selh = parseFloat(
          getComputedStyle(bookEl).getPropertyValue("--selh"),
        );
        if (selh) {
          bookExtra = bookEl.getBoundingClientRect().height - selh;
        }
      }
      const infoEl = sh?.querySelector(".info");
      const infoH = infoEl ? infoEl.getBoundingClientRect().height : 0;
      const bottomReserve = Math.max(padBottom, 10 + infoH);
      const bodyPad =
        parseFloat(getComputedStyle(document.body).paddingBottom) || 0;
      const hMax =
        avail - headerH - padTop - bookExtra - bottomReserve - bodyPad;
      setCoverH(Math.min(360, Math.max(300, hMax)));
    }
    upd();
    const onVp = () => upd();
    window.addEventListener("resize", onVp);
    window.addEventListener("orientationchange", onVp);
    window.visualViewport?.addEventListener("resize", onVp);
    return () => {
      window.removeEventListener("resize", onVp);
      window.removeEventListener("orientationchange", onVp);
      window.visualViewport?.removeEventListener("resize", onVp);
    };
  }, [selectedId, infoBook]);

  // Auto-open one book left of center on first load
  // (20 books → opens book #9).
  const didAutoPick = useRef(false);
  useEffect(() => {
    if (didAutoPick.current || visible.length === 0) return;
    didAutoPick.current = true;
    const idx = Math.max(0, Math.ceil(visible.length / 2) - 2);
    setSelectedId(visible[idx].id);
  }, [visible]);

  // Clear selection if it left the visible set.
  useEffect(() => {
    if (selectedId && !visible.some((b) => b.id === selectedId)) {
      setSelectedId(null);
    }
  }, [visible, selectedId]);

  // Re-centering on selection/filter change resets free-scroll pan.
  useEffect(() => {
    panRef.current = 0;
    setPanXState(0);
  }, [selectedId, visible]);

  const selectedIndex = visible.findIndex((b) => b.id === selectedId);

  const pick = useCallback((id: string) => {
    setSelectedId(id);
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
    }, 380);
    return () => clearTimeout(t);
  }, [selectedId, visible, infoBook]);

  // Measure the spot below the pulled book (re-run after width transitions).
  useEffect(() => {
    const shelf = shelfRef.current;
    if (!shelf || !selectedId) {
      setInfoPos(null);
      return;
    }
    function measure() {
      const el = shelfRef.current?.querySelector<HTMLElement>(
        `.book[data-id="${selectedId}"]`,
      );
      const sh = shelfRef.current;
      const sr = sh?.getBoundingClientRect();
      if (el && sh && sr) {
        const r = el.getBoundingClientRect();
        setInfoPos({
          left: sh.scrollLeft + sh.clientWidth / 2,
          top: r.bottom - sr.top + 10,
        });
      }
    }
    measure();
    const start = performance.now();
    let raf = 0;
    const tick = () => {
      measure();
      if (performance.now() - start < 800) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    shelf.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(raf);
      shelf.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [selectedId, visible, coverAr]);

  // Translate the whole row so the selected book's final cover center
  // lands on the shelf's horizontal center. Computed analytically from
  // the final slot widths (D spine pitch, W cover width) — never from
  // mid-animation measurements. Instant on first layout and resize.
  useIsoLayoutEffect(() => {
    const shelf = shelfRef.current;
    if (!shelf || visible.length === 0) {
      setRowOffset(0);
      return;
    }
    const s = selectedIndex >= 0 ? selectedIndex : 0;
    const b = visible[s];
    const hChanged = prevCoverH.current !== coverH;
    prevCoverH.current = coverH;
    const instant = !centeredOnce.current || hChanged;
    centeredOnce.current = true;
    function apply(instant: boolean) {
      const sh = shelfRef.current;
      const row = rowRef.current;
      if (!sh || !row || !b) return;
      const cs = getComputedStyle(sh);
      const dw = parseFloat(cs.getPropertyValue("--dw")) || 56;
      const dm = parseFloat(cs.getPropertyValue("--dm")) || 2;
      const sl = parseFloat(cs.getPropertyValue("--sl")) || 16;
      const mon = parseFloat(cs.getPropertyValue("--mon")) || 16;
      const padL = parseFloat(cs.paddingLeft) || 0;
      const pitch = dw + sl + 2 * dm;
      const halfW =
        (b.id === selectedId
          ? bookSize(b, coverAr, coverCap, coverH).w
          : dw + sl) / 2;
      // No selection: center the whole spine row as a group. Peek-side
      // books are wider (D+SL) than plain spines (D), so sum both pitches.
      const peekCount = visible.filter(
        (_, i) => i < (visible.length - 1) / 2,
      ).length;
      const rowW =
        peekCount * (dw + sl + 2 * dm) +
        (visible.length - peekCount) * (dw + 2 * dm);
      const tx =
        selectedIndex >= 0
          ? sh.clientWidth / 2 -
            padL -
            (s * pitch + mon + halfW)
          : sh.clientWidth / 2 - padL - rowW / 2;
      if (instant) row.classList.add("no-anim");
      setRowOffset(tx);
      if (instant) {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => row.classList.remove("no-anim")),
        );
      }
    }
    apply(instant);
    const onResize = () => apply(true);
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    window.visualViewport?.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      window.visualViewport?.removeEventListener("resize", onResize);
    };
  }, [selectedId, selectedIndex, visible, coverAr, coverCap, coverH]);

  // Free-scroll bounds for the spine row. translateX may range so the
  // first book never passes the left padding and the last book never
  // passes the right padding — but a centered selection may sit outside
  // that range, so the current center offset is always reachable.
  function getPanBounds() {
    const sh = shelfRef.current;
    const row = rowRef.current;
    if (!sh || !row) return null;
    const cs = getComputedStyle(sh);
    const padL = parseFloat(cs.paddingLeft) || 0;
    const padR = parseFloat(cs.paddingRight) || 0;
    const avail = sh.clientWidth - padL - padR;
    const rowW = row.scrollWidth;
    if (rowW <= avail + 2) return null;
    const minTx = sh.clientWidth - padR - rowW - padL;
    const center = offsetRef.current;
    return { lo: Math.min(minTx, center), hi: Math.max(0, center) };
  }

  const clampNum = (v: number, a: number, b: number) =>
    Math.min(Math.max(v, a), b);

  // Mouse wheel / trackpad scrolls the row horizontally. Only hijacks
  // the wheel while the row can actually move in that direction.
  useEffect(() => {
    const sh = shelfRef.current;
    if (!sh) return;
    function onWheel(e: WheelEvent) {
      if (e.ctrlKey) return;
      const d =
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!d) return;
      const b = getPanBounds();
      if (!b) return;
      const center = offsetRef.current;
      const cur = clampNum(center + panRef.current, b.lo, b.hi);
      const next = clampNum(cur - d, b.lo, b.hi);
      if (next === cur) return;
      e.preventDefault();
      panRef.current = next - center;
      setPanXState(panRef.current);
      const row = rowRef.current;
      if (row) {
        row.classList.add("no-anim");
        if (wheelTimer.current) clearTimeout(wheelTimer.current);
        wheelTimer.current = setTimeout(
          () => row.classList.remove("no-anim"),
          160,
        );
      }
    }
    sh.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      sh.removeEventListener("wheel", onWheel);
      if (wheelTimer.current) clearTimeout(wheelTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pointer drag pans the row; a >6px move suppresses the click that
  // would otherwise select/deselect a book on release.
  function onShelfPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse") {
      if (e.button !== 0) return;
      // Prevent native text-selection/drag hijack on desktop so the
      // pointer stream keeps flowing for the whole drag.
      e.preventDefault();
    }
    dragRef.current = {
      id: e.pointerId,
      startX: e.clientX,
      startPan: panRef.current,
      moved: false,
    };
  }

  function onShelfPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    if (!d.moved) {
      if (Math.abs(dx) < 6) return;
      d.moved = true;
      // Capture only once the drag is real — capturing on pointerdown
      // would retarget the click to the shelf and break book clicks.
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
      rowRef.current?.classList.add("no-anim");
    }
    const b = getPanBounds();
    if (!b) return;
    const center = offsetRef.current;
    const pan = clampNum(
      d.startPan + dx,
      b.lo - center,
      b.hi - center,
    );
    panRef.current = pan;
    setPanXState(pan);
  }

  function onShelfPointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;
    if (d.moved) {
      suppressClick.current = true;
      setTimeout(() => {
        suppressClick.current = false;
      }, 500);
      setDragging(false);
      rowRef.current?.classList.remove("no-anim");
    }
  }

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
  const detailIdx = detailBook
    ? visible.findIndex((b) => b.id === detailBook.id)
    : -1;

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
                Afterend
              </Link>
            </h1>
            <div className="hd-tools">
              <div className={`searchbox ${filtersOpen ? "open" : ""}`}>
              <div className="sb">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-4-4" />
                </svg>
                <input
                  type="search"
                  placeholder="ค้นหาชื่อเรื่อง ผู้แต่ง สำนักพิมพ์ หรือแท็ก"
                  aria-label="ค้นหา"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <button
                  type="button"
                  className={`sb-fbtn ${filtersActive ? "on" : ""}`}
                  aria-expanded={filtersOpen}
                  aria-label="ตัวกรอง"
                  onClick={() => setFiltersOpen((o) => !o)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <line x1="4" y1="7" x2="20" y2="7" />
                    <circle cx="9" cy="7" r="2.2" />
                    <line x1="4" y1="12" x2="20" y2="12" />
                    <circle cx="15" cy="12" r="2.2" />
                    <line x1="4" y1="17" x2="20" y2="17" />
                    <circle cx="7" cy="17" r="2.2" />
                  </svg>
                </button>
              </div>
              <div className="sb-panel">
                  <div className="sb-panel-body">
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
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                aria-label="เรียงลำดับ"
              >
                <option value="default">ลำดับเดิม</option>
                <option value="title">ชื่อเรื่อง</option>
                <option value="author">ชื่อผู้แต่ง</option>
                <option value="year">ปีที่ออก</option>
                <option value="price">ราคา</option>
                <option value="spine">สีสัน</option>
              </select>
              <div className="pf-body">
                      <span className="pf-label">ราคา</span>
                      <div className="pf-range">
                    <span className="pf-track" aria-hidden="true">
                      <i
                        style={{
                          left: `${((pmin - priceBounds.lo) / (priceBounds.hi - priceBounds.lo)) * 100}%`,
                          right: `${100 - ((pmax - priceBounds.lo) / (priceBounds.hi - priceBounds.lo)) * 100}%`,
                        }}
                      />
                    </span>
                    <input
                      type="range"
                      min={priceBounds.lo}
                      max={priceBounds.hi}
                      step={10}
                      value={pmin}
                      onChange={(e) =>
                        setPriceMin(
                          Math.min(Number(e.target.value), pmax),
                        )
                      }
                      aria-label="ราคาต่ำสุด"
                    />
                    <input
                      type="range"
                      min={priceBounds.lo}
                      max={priceBounds.hi}
                      step={10}
                      value={pmax}
                      onChange={(e) =>
                        setPriceMax(
                          Math.max(Number(e.target.value), pmin),
                        )
                      }
                      aria-label="ราคาสูงสุด"
                    />
                  </div>
                  <div className="pf-nums">
                    <input
                      type="number"
                      min={priceBounds.lo}
                      max={priceBounds.hi}
                      step={1}
                      value={priceMin ?? ""}
                      placeholder={String(priceBounds.lo)}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v === "") {
                          setPriceMin(null);
                          return;
                        }
                        const n = Math.round(Number(v));
                        if (Number.isFinite(n))
                          setPriceMin(Math.min(Math.max(n, priceBounds.lo), pmax));
                      }}
                      aria-label="ราคาต่ำสุด (บาท)"
                    />
                    <span>–</span>
                    <input
                      type="number"
                      min={priceBounds.lo}
                      max={priceBounds.hi}
                      step={1}
                      value={priceMax ?? ""}
                      placeholder={String(priceBounds.hi)}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v === "") {
                          setPriceMax(null);
                          return;
                        }
                        const n = Math.round(Number(v));
                        if (Number.isFinite(n))
                          setPriceMax(Math.max(Math.min(n, priceBounds.hi), pmin));
                      }}
                      aria-label="ราคาสูงสุด (บาท)"
                    />
                    <span>บาท</span>
                    </div>
                  </div>
                </div>
              </div>
              </div>
            </div>
            <div className="hd-acct">
              <button
                type="button"
                className="burger theme-btn"
                aria-label={
                  theme === "dark" ? "เปลี่ยนเป็นโหมดสว่าง" : "เปลี่ยนเป็นโหมดมืด"
                }
                onClick={toggleTheme}
              >
                {theme === "dark" ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
                  </svg>
                )}
              </button>
              <div className="acct">
                <button
                  type="button"
                  className="burger"
                  aria-haspopup="menu"
                  aria-expanded={acctOpen}
                  aria-label="เมนู"
                  onClick={() => setAcctOpen((o) => !o)}
                >
                  <span />
                  <span />
                  <span />
                </button>
                {acctOpen && (
                  <div className="acct-menu" role="menu">
                    {user ? (
                      <>
                        <div className="acct-who">
                          <span className="avatar" aria-hidden="true">
                            {user.name.trim().charAt(0).toUpperCase()}
                          </span>
                          <b>{user.name}</b>
                        </div>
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
                      </>
                    ) : (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAcctOpen(false);
                          setAuthOpen(true);
                        }}
                      >
                        เข้าสู่ระบบ
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        <div className="grass-divider" aria-hidden="true" />
        <div className="wrap">
          <p className="hd-count">{visible.length} รายการ</p>
        </div>
      </header>

      <div
        className={`shelf ${dragging ? "dragging" : ""}`}
        ref={shelfRef}
        role="listbox"
        aria-label="ชั้นหนังสือ"
        onPointerDown={onShelfPointerDown}
        onPointerMove={onShelfPointerMove}
        onPointerUp={onShelfPointerEnd}
        onPointerCancel={onShelfPointerEnd}
        onClickCapture={(e) => {
          if (suppressClick.current) {
            suppressClick.current = false;
            e.preventDefault();
            e.stopPropagation();
          }
        }}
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
          <div
            className="shelf-row"
            ref={rowRef}
            style={{
              transform: `translateX(${rowOffset + panX}px)`,
            }}
          >
          {visible.map((b, i) => {
            const on = b.id === selectedId;
            // Left of the selected book keeps the cover-edge peek;
            // right side shows a plain spine. No selection: split at
            // the group's visual center.
            const peek =
              selectedIndex >= 0
                ? i < selectedIndex
                : i < (visible.length - 1) / 2;
            const hasCover = !!b.cover_url && !failedCovers.has(b.id);
            const coverReady = hasCover && loadedCovers.has(b.id);
            const bg = b.spine_color ?? b.dominant_color ?? "var(--card)";
            const fg = b.spine_color
              ? textColorFor(b.spine_color)
              : (b.text_color ?? "var(--ink)");
            const size = bookSize(b, coverAr, coverCap, coverH);
            return (
              <button
                key={b.id}
                type="button"
                role="option"
                aria-selected={on}
                aria-label={b.title}
                data-id={b.id}
                className={`book ${on ? "on" : ""} ${peek ? "peek" : ""} ${
                  hasCover && !coverReady ? "skel" : ""
                }`}
                style={
                  {
                    "--bg": bg,
                    "--fg": fg,
                    "--selw": `${size.w}px`,
                    "--selh": `${size.h}px`,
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
                <i className="sh" aria-hidden="true" />
                <span className="cube" aria-hidden="true">
                  {/* Front — cover */}
                  <span className="f front cv">
                    {hasCover ? (
                      <Image
                        src={b.cover_url!}
                        alt={`ปกหนังสือ ${b.title}`}
                        width={Math.round(size.w * 3)}
                        height={Math.round(size.h * 3)}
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
                    <i className="dim" aria-hidden="true" />
                  </span>
                  {/* Back — solid spine color */}
                  <span className="f back" />
                  {/* Spine — title / author */}
                  <span className="f spine sp">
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
                    <i>{b.author ?? ""}</i>
                  </span>
                  {/* Pages — fore edge */}
                  <span className="f pages" />
                </span>
              </button>
            );
          })}
          </div>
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
              {[
                infoBook.category,
                infoBook.year ? `${infoBook.year + 543}` : null,
              ]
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
        nav={
          detailBook && detailIdx !== -1
            ? {
                prev: detailIdx > 0,
                next: detailIdx < visible.length - 1,
                go: (d: 1 | -1) => {
                  const n = visible[detailIdx + d];
                  if (n) setDetailBook(n);
                },
              }
            : null
        }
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
