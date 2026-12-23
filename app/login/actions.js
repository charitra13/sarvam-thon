"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  SESSION_COOKIE,
  SESSION_DAYS,
  createSession,
  isConfigured,
  isPassword,
} from "../../lib/session.js";

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

export async function loginAction(_prev, formData) {
  if (!isConfigured()) {
    return {
      error: "Login is not set up yet. Set SHOP_PASSWORD (12 characters or more) and restart.",
    };
  }

  if (!isPassword(formData.get("password"))) {
    // shortcut: no lockout after repeated wrong guesses, add one if the site gets attacked
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return { error: "Wrong password. Please try again." };
  }

  const store = await cookies();
  store.set(SESSION_COOKIE, createSession(), {
    ...cookieOptions,
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  redirect("/");
}

export async function logoutAction() {
  const store = await cookies();
  store.set(SESSION_COOKIE, "", { ...cookieOptions, maxAge: 0 });
  redirect("/login");
}
