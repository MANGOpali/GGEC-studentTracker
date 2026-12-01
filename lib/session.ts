import { getIronSession, IronSession, SessionOptions } from "iron-session";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";

export interface SessionData {
  userId: string;
  email: string;
  name: string;
  role: "ADMIN" | "COUNSELLOR" | "RECEPTIONIST" | "TEACHER";
  branchId?: string;
}

const DEV_FALLBACK_SECRET = "dev-only-insecure-secret-do-not-use-in-production";

function getSessionSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET must be set to at least 32 characters in production");
  }
  return DEV_FALLBACK_SECRET;
}

export const sessionOptions: SessionOptions = {
  // Getter so the check runs when a session is used, not at build/import time
  get password() {
    return getSessionSecret();
  },
  cookieName: "ggec_session",
  cookieOptions: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7, // 7 days
  },
};

export async function getSession(): Promise<IronSession<SessionData>> {
  const cookieStore = await cookies();
  return getIronSession<SessionData>(cookieStore, sessionOptions);
}

export async function getSessionFromRequest(
  req: NextRequest,
  res: NextResponse
): Promise<IronSession<SessionData>> {
  return getIronSession<SessionData>(req, res, sessionOptions);
}
