import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { lookupByIsbn } from "@/lib/lookup/isbn-lookup";
import { isbnLookupSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * POST /api/books/lookup — admin-only ISBN metadata + cover lookup.
 * Does NOT persist anything; returns data for the add-book form to review.
 */
export async function POST(request: Request) {
  const supabase = await createClient();

  // Must verify the user server-side — never trust client claims.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  }

  // Role lives in profiles.role which is not column-granted to clients;
  // is_admin() is a security-definer RPC and is the only supported check.
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (isAdmin !== true) {
    return NextResponse.json({ error: "เฉพาะผู้ดูแลระบบเท่านั้น" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "รูปแบบคำขอไม่ถูกต้อง" }, { status: 400 });
  }

  const parsed = isbnLookupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "กรุณาระบุ ISBN" }, { status: 400 });
  }

  const result = await lookupByIsbn(parsed.data.isbn);
  return NextResponse.json(result, { status: result.found ? 200 : 404 });
}
