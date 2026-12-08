/**
 * verify:seed — confirms every stored cover_url responds 200 with a real
 * image, and that at least 6 books have real covers (spec acceptance).
 */
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
    break;
  } catch {
    /* try next */
  }
}

const MIN_BYTES = 5 * 1024;

async function checkCover(url: string): Promise<{ ok: boolean; reason?: string }> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15_000);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    const ct = res.headers.get("content-type") ?? "";
    if (!ct.startsWith("image/")) return { ok: false, reason: `content-type ${ct}` };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < MIN_BYTES) return { ok: false, reason: "ไฟล์เล็กเกินไป" };
    const meta = await sharp(buf).metadata();
    if (!meta.width || meta.width < 200) return { ok: false, reason: "ภาพแคบเกินไป" };
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "fetch ล้มเหลว" };
  }
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error("ต้องตั้ง NEXT_PUBLIC_SUPABASE_URL และ SUPABASE_SERVICE_ROLE_KEY");
    process.exit(1);
  }
  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: books, error } = await supabase
    .from("books")
    .select("id,title,cover_url,cover_width,cover_height,dominant_color,text_color");
  if (error) throw error;
  if (!books?.length) {
    console.error("ไม่มีหนังสือในฐานข้อมูล — รัน npm run seed ก่อน");
    process.exit(1);
  }

  let covered = 0;
  let failed = 0;
  for (const b of books) {
    if (!b.cover_url) {
      console.log(`- ${b.title}: ไม่มีภาพปก`);
      continue;
    }
    const r = await checkCover(b.cover_url);
    if (r.ok) {
      covered++;
      console.log(
        `✓ ${b.title}: ${b.cover_width}x${b.cover_height} ${b.dominant_color ?? ""}`,
      );
    } else {
      failed++;
      console.log(`✗ ${b.title}: ${r.reason} (${b.cover_url})`);
    }
  }

  console.log(`\nหนังสือทั้งหมด ${books.length} เล่ม · มีปกจริง ${covered} เล่ม`);
  if (failed > 0 || covered < 6) {
    console.error("verify:seed ล้มเหลว — ต้องมีปกจริงที่ใช้งานได้อย่างน้อย 6 เล่ม");
    process.exit(1);
  }
  console.log("verify:seed ผ่าน");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
