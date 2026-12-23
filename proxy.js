import { NextResponse } from "next/server";
import { SESSION_COOKIE, isValidSession } from "./lib/session.js";

const PUBLIC_PATHS = new Set([
  "/login",
  "/api/health/db",
  "/_next/image",
  "/favicon.ico",
  "/og-image.png",
]);

function isPublic(pathname) {
  return (
    PUBLIC_PATHS.has(pathname) ||
    pathname === "/_next/static" ||
    pathname.startsWith("/_next/static/")
  );
}

export function proxy(request) {
  const { pathname } = request.nextUrl;
  const authenticated = isValidSession(request.cookies.get(SESSION_COOKIE)?.value);

  if (pathname === "/login") {
    if (authenticated && (request.method === "GET" || request.method === "HEAD")) {
      return NextResponse.redirect(new URL("/", request.url));
    }
    return NextResponse.next();
  }

  if (isPublic(pathname) || authenticated) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  }

  return NextResponse.redirect(new URL("/login", request.url));
}
