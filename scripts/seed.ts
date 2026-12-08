/**
 * Afterend seed — real books only.
 *
 * For each spec entry it searches Google Books / Open Library for a matching
 * ISBN, verifies title+author, then runs the same lookup pipeline as the
 * admin "ISBN lookup" feature (real metadata + real cover + dominant color).
 * Books that can't be verified are skipped and reported — never faked.
 *
 * Idempotent: books upsert by isbn; reviews upsert by (book_id, user_id).
 *
 * Env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 *      optional GOOGLE_BOOKS_API_KEY.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { lookupByIsbn } from "../src/lib/lookup/isbn-lookup";
import {
  findVerifiedCandidates,
  isThaiLanguage,
  titleMatches,
  type SeedBookSpec,
} from "./lib/book-search";

// tsx does not auto-load env files — load .env.local / .env manually.
for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
    break;
  } catch {
    /* try next */
  }
}

const BOOKS: SeedBookSpec[] = [
  { expectedTitle: "ความสุขของกะทิ", expectedAuthor: "งามพรรณ เวชชาชีวะ" },
  { expectedTitle: "คำพิพากษา", expectedAuthor: "ชาติ กอบจิตติ" },
  { expectedTitle: "ปีศาจ", expectedAuthor: "เสนีย์ เสาวพงศ์" },
  {
    expectedTitle: "The Little Prince",
    expectedAuthor: "Antoine de Saint-Exupéry",
    preferThaiEdition: true,
  },
  {
    expectedTitle: "Sapiens",
    expectedAuthor: "Yuval Noah Harari",
    preferThaiEdition: true,
  },
  {
    expectedTitle: "Atomic Habits",
    expectedAuthor: "James Clear",
    preferThaiEdition: true,
  },
  {
    expectedTitle: "1984",
    expectedAuthor: "George Orwell",
    preferThaiEdition: true,
  },
  {
    expectedTitle: "Norwegian Wood",
    expectedAuthor: "Haruki Murakami",
    preferThaiEdition: true,
  },
];

const TEST_USERS = [
  {
    email: "admin@dokyah.dev",
    password: "Dokyah-Dev-Admin-1",
    displayName: "ผู้ดูแล Afterend",
    role: "admin" as const,
  },
  {
    email: "user1@dokyah.dev",
    password: "Dokyah-Dev-User-01",
    displayName: "ผู้อ่านคนที่ 1",
    role: "user" as const,
  },
  {
    email: "user2@dokyah.dev",
    password: "Dokyah-Dev-User-02",
    displayName: "ผู้อ่านคนที่ 2",
    role: "user" as const,
  },
];

// Generic opinions only — no claims about content we can't verify.
const SAMPLE_REVIEWS: { rating: number; body: string }[] = [
  { rating: 5, body: "อ่านแล้วชอบมาก เนื้อเรื่องลื่นไหล อ่านเพลินตั้งแต่ต้นจนจบ แนะนำเลย" },
  { rating: 4, body: "โดยรวมดีมาก ภาษาที่ใช้สื่อสารชัดเจน มีบางช่วงที่ยืดเยอะไปหน่อย แต่ก็ยังอ่านจบ" },
  { rating: 5, body: "ชอบสไตล์การเล่าเรื่องของผู้แต่ง อ่านแล้วติดตามได้ง่าย เก็บไว้ในชั้นหนังสือแล้ว" },
  { rating: 4, body: "เนื้อหาน่าสนใจ อ่านรู้สึกได้ถึงมุมมองที่หลากหลาย เหมาะสำหรับคนที่ชอบอ่านหนังสือ" },
  { rating: 3, body: "พอใช้ได้ค่ะ แต่คิดว่าบางบทน่าจะเล่าให้ละเอียดกว่านี้นิดหน่อย" },
  { rating: 5, body: "เล่มนี้ทำให้หยุดอ่านไม่ได้จริงๆ อ่านจบแล้วอยากแนะนำให้เพื่อนทุกคน" },
  { rating: 4, body: "คุณภาพการพิมพ์ดี เนื้อเรื่องน่าติดตาม อ่านสบายตา เหมาะกับการอ่านก่อนนอน" },
  { rating: 5, body: "เป็นอีกหนึ่งเล่มที่อ่านแล้วประทับใจ เก็บไว้ในชั้นหนังสือเพื่ออ่านซ้ำ" },
];

async function ensureUser(
  supabase: SupabaseClient,
  u: (typeof TEST_USERS)[number],
): Promise<string> {
  const { data: list } = await supabase.auth.admin.listUsers({ perPage: 1000 });
  const existing = list?.users.find((x) => x.email === u.email);
  if (existing) return existing.id;
  const { data, error } = await supabase.auth.admin.createUser({
    email: u.email,
    password: u.password,
    email_confirm: true,
    user_metadata: { display_name: u.displayName },
  });
  if (error || !data.user) throw error ?? new Error(`สร้างผู้ใช้ ${u.email} ไม่สำเร็จ`);
  return data.user.id;
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error(
      "ต้องตั้ง NEXT_PUBLIC_SUPABASE_URL และ SUPABASE_SERVICE_ROLE_KEY (ดู .env.example)",
    );
    process.exit(1);
  }
  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // ---- users ----
  const userIds: Record<string, string> = {};
  for (const u of TEST_USERS) {
    userIds[u.email] = await ensureUser(supabase, u);
    console.log(`user: ${u.email}`);
  }
  // Promote admin via service role (bypasses RLS; role is server-only data).
  await supabase
    .from("profiles")
    .update({ role: "admin" })
    .eq("id", userIds[TEST_USERS[0].email]);

  // ---- books ----
  const seededBookIds: string[] = [];
  const skipped: string[] = [];

  for (const spec of BOOKS) {
    process.stdout.write(`ค้นหา: ${spec.expectedTitle} — ${spec.expectedAuthor} … `);
    const candidates = await findVerifiedCandidates(spec);
    if (!candidates.length) {
      console.log("ไม่พบ ISBN ที่ตรงกัน — ข้าม");
      skipped.push(`${spec.expectedTitle} (${spec.expectedAuthor})`);
      continue;
    }

    // Try each candidate ISBN; accept the first whose looked-up metadata
    // verifies (Thai editions are accepted by author alone — translated
    // titles legitimately differ from the spec title).
    let done = false;
    for (const candidate of candidates.slice(0, 4)) {
      console.log(`\n  ลอง ISBN ${candidate.isbn} [${candidate.source}]`);
      const res = await lookupByIsbn(candidate.isbn);
      if (!res.found || !res.book) {
        console.log(`    lookup ล้มเหลว: ${res.message ?? ""}`);
        continue;
      }
      const b = res.book;
      const titleOk =
        titleMatches(spec.expectedTitle, b.title ?? "") ||
        (spec.preferThaiEdition && isThaiLanguage(candidate.language));
      if (!titleOk) {
        console.log(`    ชื่อเรื่องที่ได้ ("${b.title}") ไม่ตรง — ลอง ISBN ถัดไป`);
        continue;
      }
      const { data: upserted, error } = await supabase
        .from("books")
        .upsert(
          {
            isbn: b.isbn,
            title: b.title,
            author: b.author,
            publisher: b.publisher,
            category: b.category,
            format: b.format,
            year: b.year,
            price: b.price,
            synopsis: b.synopsis,
            cover_url: b.cover_url,
            cover_width: b.cover_width,
            cover_height: b.cover_height,
            cover_source: b.cover_source,
            dominant_color: b.dominant_color,
            text_color: b.text_color,
          },
          { onConflict: "isbn" },
        )
        .select("id")
        .single();
      if (error || !upserted) {
        console.log(`    upsert ล้มเหลว: ${error?.message}`);
        continue;
      }
      seededBookIds.push(upserted.id);

      // Replace sources (idempotent).
      await supabase.from("book_sources").delete().eq("book_id", upserted.id);
      if (b.sources.length) {
        await supabase.from("book_sources").insert(
          b.sources.map((s) => ({
            book_id: upserted.id,
            label: s.label,
            url: s.url,
          })),
        );
      }
      console.log(
        `    ✓ ${b.title}${b.cover_url ? " (มีปก)" : " (ไม่มีปก)"}`,
      );
      done = true;
      break;
    }
    if (!done) {
      console.log("    ไม่มี ISBN ที่ผ่านการตรวจสอบ — ข้าม");
      skipped.push(`${spec.expectedTitle} (${spec.expectedAuthor})`);
    }
  }

  // ---- sample reviews (test data — noted in README) ----
  const reviewers = [userIds[TEST_USERS[1].email], userIds[TEST_USERS[2].email]];
  let reviewCount = 0;
  for (let i = 0; i < Math.min(8, seededBookIds.length * reviewers.length); i++) {
    const bookId = seededBookIds[i % seededBookIds.length];
    const uid = reviewers[i % reviewers.length];
    const r = SAMPLE_REVIEWS[i % SAMPLE_REVIEWS.length];
    const { error } = await supabase.from("reviews").upsert(
      {
        book_id: bookId,
        user_id: uid,
        rating: r.rating,
        body: r.body,
      },
      { onConflict: "book_id,user_id" },
    );
    if (!error) reviewCount++;
  }

  console.log("\n=== สรุป ===");
  console.log(`หนังสือที่ seed: ${seededBookIds.length}/${BOOKS.length}`);
  console.log(`รีวิวตัวอย่าง: ${reviewCount} รีวิว (ข้อมูลทดสอบ)`);
  if (skipped.length) {
    console.log("ข้ามเล่มเหล่านี้ (ไม่มีข้อมูลจริงที่ตรงกัน):");
    skipped.forEach((s) => console.log(`  - ${s}`));
  }
  if (seededBookIds.length < 6) {
    console.log("คำเตือน: มีหนังสือน้อยกว่า 6 เล่มที่ seed สำเร็จ");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
