import { NextResponse } from "next/server";
import { signedIn } from "../../../lib/auth.js";
import { searchAll } from "../../../lib/data.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  if (!(await signedIn())) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  try {
    return NextResponse.json(await searchAll(request.nextUrl.searchParams.get("q")));
  } catch (error) {
    console.error("Search failed.", error);
    return NextResponse.json({ error: "Could not search." }, { status: 500 });
  }
}
