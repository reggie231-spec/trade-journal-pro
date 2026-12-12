import { cookies } from "next/headers";
import { AUTH_COOKIE, passwordConfigured, SESSION_MAX_AGE, sessionToken, verifyPassword } from "@/server/auth";
import { bad, handler, ok } from "@/server/api";

export const POST = handler(
  async (request: Request) => {
    if (!passwordConfigured()) return ok({ authenticated: true });
    const { password } = (await request.json()) as { password?: string };
    if (typeof password !== "string" || !password || !verifyPassword(password))
      return bad("Wrong password", 401);
    const jar = await cookies();
    jar.set(AUTH_COOKIE, sessionToken(), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.JOURNAL_HOSTED === "1" || new URL(request.url).protocol === "https:",
      path: "/",
      maxAge: SESSION_MAX_AGE,
    });
    return ok({ authenticated: true });
  },
  { public: true },
);
