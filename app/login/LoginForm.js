"use client";

import { useActionState } from "react";
import { Mark, Wordmark } from "../../components/Brand.js";
import ThemeSwitch from "../../components/ThemeSwitch.js";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { loginAction } from "./actions.js";

export default function LoginForm() {
  const [state, formAction, pending] = useActionState(loginAction, null);
  const wrong = state?.error ? true : undefined;
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 p-4">
      <div className="flex items-center gap-3">
        <Mark className="size-9 text-xl" />
        <Wordmark className="text-2xl" />
      </div>
      <Card className="w-full max-w-sm p-6">
        <form action={formAction}>
          <FieldGroup>
            <div>
              <h1 className="text-lg font-semibold tracking-tight">Sign in</h1>
              <p className="mt-1 text-muted-foreground">Use the shop password.</p>
            </div>
            <Field data-invalid={wrong}>
              <FieldLabel htmlFor="shop-password">Password</FieldLabel>
              <Input id="shop-password" name="password" type="password" autoComplete="current-password" required aria-invalid={wrong} />
              <FieldError>{state?.error}</FieldError>
            </Field>
            <Button type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
          </FieldGroup>
        </form>
      </Card>
      <ThemeSwitch className="w-36" />
    </main>
  );
}
