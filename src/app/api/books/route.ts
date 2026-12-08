import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { bookUpsertSchema } from "@/lib/validation";

export const runtime = "nodejs";

/**
 * Admin book mutations. Every request:
 *  1. verifies the caller with auth.getUser() (never getSession),
 *  2. checks profiles.role via the is_admin() security-definer RPC,
 *  3. validates input with zod,
 *  4. writes through the *user-session* client so RLS still applies.
 */
async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, error: NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 }) };
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (isAdmin !== true) {
    return { supabase, error: NextResponse.json({ error: "เฉพาะผู้ดูแลระบบเท่านั้น" }, { status: 403 }) };
  }
  return { supabase, error: null };
}

export async function POST(request: Request) {
  const { supabase, error } = await requireAdmin();
  if (error) return error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "รูปแบบคำขอไม่ถูกต้อง" }, { status: 400 });
  }
  const parsed = bookUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "ข้อมูลหนังสือไม่ถูกต้อง", issues: parsed.error.issues.map((i) => i.message) },
      { status: 400 },
    );
  }
  const { sources, ...book } = parsed.data;

  const { data: inserted, error: insErr } = await supabase
    .from("books")
    .insert({
      isbn: book.isbn || null,
      title: book.title,
      author: book.author || null,
      publisher: book.publisher || null,
      category: book.category || null,
      tags: book.tags,
      format: book.format,
      year: book.year ?? null,
      price: book.price ?? null,
      synopsis: book.synopsis || null,
      cover_url: book.cover_url || null,
      cover_width: book.cover_width ?? null,
      cover_height: book.cover_height ?? null,
      cover_source: book.cover_source ?? null,
      dominant_color: book.dominant_color ?? null,
      text_color: book.text_color ?? null,
      spine_color: book.spine_color ?? null,
    })
    .select("id")
    .single();
  if (insErr) {
    const msg = insErr.message.includes("duplicate") || insErr.code === "23505"
      ? "มีหนังสือที่ใช้ ISBN นี้อยู่แล้ว"
      : `บันทึกหนังสือไม่สำเร็จ: ${insErr.message}`;
    return NextResponse.json({ error: msg }, { status: 409 });
  }

  if (sources.length) {
    const { error: srcErr } = await supabase.from("book_sources").insert(
      sources.map((s) => ({ book_id: inserted.id, label: s.label, url: s.url || null })),
    );
    if (srcErr) return NextResponse.json({ error: "บันทึกลิงก์ไม่สำเร็จ" }, { status: 500 });
  }
  return NextResponse.json({ id: inserted.id }, { status: 201 });
}

export async function PATCH(request: Request) {
  const { supabase, error } = await requireAdmin();
  if (error) return error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "รูปแบบคำขอไม่ถูกต้อง" }, { status: 400 });
  }
  const { id, ...rest } = (body ?? {}) as Record<string, unknown>;
  if (typeof id !== "string") {
    return NextResponse.json({ error: "ต้องระบุหนังสือ" }, { status: 400 });
  }
  const parsed = bookUpsertSchema.safeParse(rest);
  if (!parsed.success) {
    return NextResponse.json({ error: "ข้อมูลหนังสือไม่ถูกต้อง" }, { status: 400 });
  }
  const { sources, ...book } = parsed.data;

  const { error: updErr } = await supabase
    .from("books")
    .update({
      isbn: book.isbn || null,
      title: book.title,
      author: book.author || null,
      publisher: book.publisher || null,
      category: book.category || null,
      tags: book.tags,
      format: book.format,
      year: book.year ?? null,
      price: book.price ?? null,
      synopsis: book.synopsis || null,
      cover_url: book.cover_url || null,
      cover_width: book.cover_width ?? null,
      cover_height: book.cover_height ?? null,
      cover_source: book.cover_source ?? null,
      dominant_color: book.dominant_color ?? null,
      text_color: book.text_color ?? null,
      spine_color: book.spine_color ?? null,
    })
    .eq("id", id);
  if (updErr) {
    console.error("book update failed:", updErr);
    return NextResponse.json(
      { error: `แก้ไขหนังสือไม่สำเร็จ: ${updErr.message}` },
      { status: 500 },
    );
  }

  await supabase.from("book_sources").delete().eq("book_id", id);
  if (sources.length) {
    await supabase.from("book_sources").insert(
      sources.map((s) => ({ book_id: id, label: s.label, url: s.url || null })),
    );
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const { supabase, error } = await requireAdmin();
  if (error) return error;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ต้องระบุหนังสือ" }, { status: 400 });
  const { error: delErr } = await supabase.from("books").delete().eq("id", id);
  if (delErr) return NextResponse.json({ error: "ลบหนังสือไม่สำเร็จ" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
