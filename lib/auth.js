import { cookies } from "next/headers";
import { SESSION_COOKIE, isValidSession } from "./session.js";

export async function signedIn() {
  const store = await cookies();
  return isValidSession(store.get(SESSION_COOKIE)?.value);
}
