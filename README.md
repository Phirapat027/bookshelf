# Afterend — ชั้นหนังสือ

เว็บแอป “ชั้นหนังสือ” ที่แสดงหนังสือจริงเป็นสันเรียงบนชั้น กดเล่มเพื่อดึงปกจริงออกมา
กดซ้ำเพื่ออ่านรายละเอียด พร้อมระบบเข้าสู่ระบบและรีวิว (Supabase)

## Stack

- Next.js (App Router) + TypeScript
- Supabase: Postgres + Auth + RLS (migration ใน `supabase/migrations/`)
- `@supabase/ssr` (session ใน cookie), `@supabase/supabase-js`
- zod สำหรับ validate input, CSS เขียนเอง (tokens ตามต้นแบบ)
- Vitest (unit) + Playwright (e2e) + pgTAP (`supabase/tests/rls.test.sql`)

## ติดตั้งและรัน (local)

ต้องมี Docker Desktop (สำหรับ `supabase start`) และ Node.js 20+

```bash
npm install
cp .env.example .env.local        # คีย์ local demo มีอยู่แล้วในไฟล์ตัวอย่าง
supabase start                    # รัน Postgres/Auth local + apply migrations
npm run seed                      # สร้างหนังสือจริง + ผู้ใช้ทดลอง + รีวิวตัวอย่าง
npm run dev                       # http://localhost:3000
```

คำสั่งที่มีประโยชน์:

```bash
npm run verify:seed   # ตรวจว่า cover_url ทุกเล่มตอบ 200 และเป็นภาพจริง (ต้องมี ≥6 เล่มมีปก)
npm test              # unit tests (ISBN, title matching, validation, contrast)
npm run test:e2e      # Playwright e2e (ต้อง seed ก่อน)
npm run typecheck     # tsc --noEmit
supabase test db      # pgTAP RLS tests
npm run gen:types     # สร้าง TypeScript types จาก DB
```

### บัญชีทดลอง (สร้างโดย `npm run seed` — ข้อมูลทดสอบเท่านั้น)

| บทบาท | อีเมล | รหัสผ่าน |
|---|---|---|
| admin | `admin@dokyah.dev` | `Dokyah-Dev-Admin-1` |
| user | `user1@dokyah.dev` | `Dokyah-Dev-User-01` |
| user | `user2@dokyah.dev` | `Dokyah-Dev-User-02` |

รหัสผ่านเหล่านี้สำหรับ development เท่านั้น ห้ามใช้ใน production

## Seed: หนังสือจริงเท่านั้น

`npm run seed` ค้นหา ISBN ของหนังสือที่กำหนดผ่าน **Google Books API** ก่อน แล้ว
**Open Library** ตามลำดับ ตรวจว่าชื่อ+ผู้แต่งที่ได้ตรงกับที่ระบุ (รองรับฉบับแปล
ภาษาไทยสำหรับเล่ม 4–8) จากนั้นดึงข้อมูลจริง + ภาพปกจริง + คำนวณ dominant color
เก็บลง DB แบบ idempotent (upsert ตาม `isbn`) เล่มที่หาไม่เจอจะถูกข้ามและรายงาน

- **`GOOGLE_BOOKS_API_KEY`** (ไม่บังคับ): เพิ่มใน `.env.local` เพื่อเพิ่ม quota
  (ฟรีที่ Google Cloud Console) ถ้าไม่ใส่ อาจข้ามหนังสือที่ Open Library ไม่มี
- ต้องมีหนังสือที่มีปกจริงอย่างน้อย 6 เล่ม — ตรวจด้วย `npm run verify:seed`
- รีวิวตัวอย่าง 8 รีวิวใน seed เป็น **ข้อมูลทดสอบ** (ความคิดเห็นทั่วไป ไม่อ้าง
  ข้อเท็จจริงเกี่ยวกับเนื้อหา)

## Deploy (Vercel + Supabase Cloud)

1. สร้างโปรเจกต์ที่ [supabase.com](https://supabase.com) → รัน migration
   (`supabase link` + `supabase db push` หรือวาง SQL ใน SQL Editor)
2. Deploy Next.js ขึ้น Vercel แล้วตั้ง env:
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = anon/publishable key
   - `SUPABASE_SERVICE_ROLE_KEY` = service role key (**server-only**, ใช้เฉพาะ
     seed/verify — ไม่ต้องตั้งบน Vercel ถ้าไม่รันสคริปต์ฝั่งนั้น)
   - `GOOGLE_BOOKS_API_KEY` (ถ้ามี)
3. รัน `npm run seed` จากเครื่องโดยชี้ env ไปยังโปรเจกต์ cloud
4. **Production auth**: เปิด email confirmation ที่ Supabase Dashboard →
   Authentication → Providers → Email; เพิ่ม site URL/redirect URLs ของโดเมนจริง
   ใน `config.toml` หรือ dashboard
5. **Rate limit/CAPTCHA**: เปิด CAPTCHA (hCaptcha/Turnstile) ใน dashboard สำหรับ
   production; `[auth.rate_limit]` ใน `supabase/config.toml` คุม sign-up/sign-in

## ภาพปกและลิขสิทธิ์

- ปกหนังสือดึงตรงจาก `cover_url` ของ Google Books / Open Library (ไม่อัปโหลดซ้ำ)
- ภาพปกเป็นลิขสิทธิ์ของผู้จัดพิมพ์แต่ละราย แสดงเครดิตแหล่งที่มาใต้ปกใน modal
- **ห้ามดัดแปลงภาพ** (ยกเว้น resize/ครอปแถบสำหรับสันหนังสือผ่าน `next/image`)
- **หากนำไปใช้เชิงพาณิชย์ ต้องตรวจสอบเงื่อนไขการใช้งานของแต่ละแหล่งข้อมูล**
  (Google Books API Terms, Open Library covers policy) ก่อนเผยแพร่

## ความปลอดภัย

- Browser ใช้เฉพาะ anon key; service role key อยู่ในสคริปต์ server เท่านั้น
  (ไม่มีตัวแปร `NEXT_PUBLIC_` ใดเก็บ secret — ตรวจด้วย grep ใน build output)
- RLS เปิดทุกตาราง: อ่านหนังสือ/รีวิวได้ทุกคน, เขียนหนังสือเฉพาะ admin
  (`is_admin()` security-definer), รีวิว 1 เล่ม/คน, แก้/ลบเฉพาะของตัวเอง
  (admin ลบของใครก็ได้), `profiles.role` แก้ไม่ได้จาก client
- `POST /api/books/lookup` (admin เท่านั้น): ตรวจ session ด้วย `getUser()`,
  validate ISBN + check digit, timeout, allowlist โดเมนรูปภาพ (กัน SSRF)
- ข้อความรีวิว render เป็น text ล้วน (React escape) ไม่มี `dangerouslySetInnerHTML`

## โครงสร้าง

```
src/app/                  Next.js App Router (page, api/books/lookup)
src/components/           Bookshelf, BookDetail, AuthDialog, BookForm
src/lib/                  supabase clients, isbn, validation, lookup (server)
src/lib/supabase/database.types.ts   row types (regen: npm run gen:types)
supabase/migrations/      schema + RLS
supabase/tests/           pgTAP RLS tests
supabase/config.toml      local Supabase config (rate limit, min password 10)
scripts/                  seed.ts, verify-seed.ts, lib/book-search.ts
e2e/                      Playwright specs
bookshelf.html            ต้นแบบดีไซน์ (อ้างอิงเท่านั้น — ข้อมูลเป็นของสมมติ)
```

## งานต่อไป (out of scope)

- Social login, หน้าตรีเซ็ตรหัสผ่านแบบกำหนดเอง
- อัปโหลดภาพปกเอง (ตอนนี้ใช้ ISBN lookup / URL จากโดเมน allowlist เท่านั้น)
- ระบบซื้อ-ขาย/ชำระเงิน
