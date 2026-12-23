import { describe, expect, test } from "bun:test";
import { tmpdir } from "node:os";

// Started from another folder, so Bun does not load this project's .env files.
function connect(env) {
  const { stdout, stderr } = Bun.spawnSync({
    cmd: [process.execPath, "-e", "const { sql } = await import(process.argv[1]); console.log(sql.options.host[0]);", import.meta.resolve("../lib/db.js")],
    cwd: tmpdir(),
    env,
  });
  return { host: stdout.toString().trim(), error: /error: (.*)/.exec(stderr.toString())?.[1] ?? null };
}

const LIVE = "postgres://u:p@live.example/db";
const PREVIEW = "postgres://u:p@preview.example/db";

describe("which database is used", () => {
  test("a preview uses its own, never the live one", () => {
    expect(connect({ VERCEL_ENV: "preview", DATABASE_URL: LIVE, PREVIEW_DATABASE_URL: PREVIEW })).toEqual({ host: "preview.example", error: null });
  });

  test("a preview without its own stops instead of using the live one", () => {
    expect(connect({ VERCEL_ENV: "preview", DATABASE_URL: LIVE })).toEqual({
      host: "",
      error: "PREVIEW_DATABASE_URL is missing. A preview must not use the live database, so set it for Preview on Vercel.",
    });
  });

  test("the live site and a local run use DATABASE_URL", () => {
    expect(connect({ VERCEL_ENV: "production", DATABASE_URL: LIVE, PREVIEW_DATABASE_URL: PREVIEW }).host).toBe("live.example");
    expect(connect({ DATABASE_URL: LIVE }).host).toBe("live.example");
  });
});
