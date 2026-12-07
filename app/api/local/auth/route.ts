import { NextResponse } from "next/server";
import { isLocalMode, LOCAL_COOKIE } from "@/lib/local/mode";
import { localSignIn, localSignUp, SESSION_SECONDS, signSession } from "@/lib/local/store";

export const runtime = "nodejs";

/** Local-mode auth (no Supabase). Disabled unless NEXT_PUBLIC_LOCAL_MODE=1. */
export async function POST(req: Request) {
  if (!isLocalMode()) return NextResponse.json({ error: "Local mode is not enabled." }, { status: 404 });
  let body: { action?: string; email?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const email = String(body.email ?? "");
  const password = String(body.password ?? "");

  if (body.action === "logout") {
    const res = NextResponse.json({ ok: true });
    res.cookies.delete(LOCAL_COOKIE);
    return res;
  }
  if (body.action !== "signup" && body.action !== "login") return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  const out = body.action === "signup" ? localSignUp(email, password) : localSignIn(email, password);
  if (!out.user) {
    if (body.action === "login") await new Promise((r) => setTimeout(r, 400)); // slow down guessing
    return NextResponse.json({ error: out.error }, { status: body.action === "login" ? 400 : 422 });
  }
  const res = NextResponse.json({ user: out.user });
  res.cookies.set(LOCAL_COOKIE, signSession(out.user.id), { httpOnly: true, sameSite: "lax", path: "/", maxAge: SESSION_SECONDS });
  return res;
}
