import postgres from "postgres";

const isPreview = process.env.VERCEL_ENV === "preview";
const databaseUrl = isPreview ? process.env.PREVIEW_DATABASE_URL : process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error(
    isPreview
      // Vercel gives previews the live DATABASE_URL too.
      ? "PREVIEW_DATABASE_URL is missing. A preview must not use the live database, so set it for Preview on Vercel."
      : "DATABASE_URL is missing. Run neon deploy locally or set DATABASE_URL in the deployment environment.",
  );
}

// Neon's DATABASE_URL uses PgBouncer; keep one connection per warm Node instance.
export const sql =
  globalThis.__mnemonSql ??
  postgres(databaseUrl, {
    ssl: !databaseUrl.includes("sslmode=disable"), // off only for a local test database
    prepare: false,
    max: 1,
    idle_timeout: 20,
    connect_timeout: 30,
    max_lifetime: 60 * 5,
  });

// Reuse the pool when Next.js reloads server modules during development.
if (process.env.NODE_ENV !== "production") {
  globalThis.__mnemonSql = sql;
}
