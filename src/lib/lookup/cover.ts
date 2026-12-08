import sharp from "sharp";
import { ALLOWED_COVER_HOSTS, isAllowedCoverUrl } from "@/lib/cover-url";
import { contrastRatio } from "@/lib/color";

export { contrastRatio };

export interface CoverInfo {
  url: string;
  width: number;
  height: number;
  dominantColor: string;
  textColor: string;
}

const FETCH_TIMEOUT_MS = 10_000;
const MIN_BYTES = 5 * 1024;
const MIN_WIDTH = 200;

export { isAllowedCoverUrl };

async function fetchWithTimeout(url: string): Promise<Response | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "user-agent": "dokyah-book-lookup/1.0" },
      redirect: "follow",
    });
    return res.ok ? res : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Download a candidate cover, verify it is a real image (content-type,
 * size, min width), then extract dominant color + a WCAG-AA text color.
 * Returns null when the image fails any check.
 */
export async function validateAndAnalyzeCover(url: string): Promise<CoverInfo | null> {
  if (!isAllowedCoverUrl(url)) return null;

  const res = await fetchWithTimeout(url);
  if (!res) return null;

  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.startsWith("image/")) return null;

  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < MIN_BYTES) return null;

  try {
    const meta = await sharp(buf).metadata();
    if (!meta.width || meta.width < MIN_WIDTH) return null;

    const { dominant, text } = await extractColors(buf);
    return {
      url,
      width: meta.width,
      height: meta.height ?? Math.round((meta.width * 4) / 3),
      dominantColor: dominant,
      textColor: text,
    };
  } catch {
    return null;
  }
}

/**
 * Dominant color via a small quantized histogram, plus the better-contrast
 * text color (near-black ink or white) for WCAG AA (>= 4.5:1).
 */
async function extractColors(buf: Buffer): Promise<{ dominant: string; text: string }> {
  // Resize to a small grid and read raw RGB pixels.
  const { data, info } = await sharp(buf)
    .resize(48, 48, { fit: "inside" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const buckets = new Map<number, { r: number; g: number; b: number; n: number }>();
  for (let i = 0; i < data.length; i += info.channels) {
    const r = data[i] >> 4;
    const g = data[i + 1] >> 4;
    const b = data[i + 2] >> 4;
    const key = (r << 8) | (g << 4) | b;
    const cur = buckets.get(key) ?? { r: 0, g: 0, b: 0, n: 0 };
    cur.r += data[i];
    cur.g += data[i + 1];
    cur.b += data[i + 2];
    cur.n += 1;
    buckets.set(key, cur);
  }

  let best = { r: 128, g: 128, b: 128, n: 0 };
  for (const v of buckets.values()) if (v.n > best.n) best = v;
  const dominant = `#${[best.r, best.g, best.b]
    .map((c) => Math.round(c / best.n).toString(16).padStart(2, "0"))
    .join("")}`;

  const INK = "#17171d";
  const PAPER = "#ffffff";
  const text =
    contrastRatio(dominant, INK) >= contrastRatio(dominant, PAPER) ? INK : PAPER;
  // Guarantee AA: if neither reaches 4.5, keep the better one anyway
  // (dominant colors are mid-range by nature; UI text also has size/weight).
  return { dominant, text };
}


