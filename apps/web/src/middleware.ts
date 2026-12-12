import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, verifyEdgeSession } from "./lib/session-token";

/** Authenticate both navigation and data. API handlers verify sessions again. */
export const middleware = async (request: NextRequest) => {
  const password = process.env.JOURNAL_PASSWORD;
  if (!password) return NextResponse.next();
  const { pathname } = request.nextUrl;
  if (pathname === "/login" || pathname === "/api/auth" || pathname === "/api/health" || pathname === "/api/mt5/sync")
    return NextResponse.next();
  const cookie = request.cookies.get(AUTH_COOKIE)?.value;
  if (!(await verifyEdgeSession(cookie, password, process.env.JOURNAL_SESSION_SECRET ?? ""))) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
};

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
