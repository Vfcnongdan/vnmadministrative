import fs from "fs";
import path from "path";
import dotenv from "dotenv";

/**
 * Safety guard for CLI scripts (seed, import, activate, verify).
 * Defaults to local `.env`. Refuses to touch VFC shared DBs (`vfcfs`, `ep-red-cell`, `ep-shiny-base`).
 * Requires explicit `--confirm DEPLOY-PRODUCTION` for `.env.production`.
 */
export function loadAndGuardEnv(argv: string[]): {
  envFile: string;
  databaseUrl: string;
  isProd: boolean;
} {
  const getArg = (name: string): string | undefined => {
    const idx = argv.indexOf(`--${name}`);
    if (idx !== -1 && idx + 1 < argv.length) return argv[idx + 1];
    const eq = argv.find((a) => a.startsWith(`--${name}=`));
    return eq ? eq.split("=").slice(1).join("=") : undefined;
  };

  const envFile = getArg("target-env") || ".env";
  const resolved = path.resolve(process.cwd(), envFile);
  if (!fs.existsSync(resolved)) {
    throw new Error(`[db-guard] Env file not found: ${resolved}`);
  }

  const parsed = dotenv.parse(fs.readFileSync(resolved, "utf8"));
  for (const [k, v] of Object.entries(parsed)) {
    process.env[k] = v;
  }

  const url = process.env.DATABASE_URL || "";
  if (!url) {
    throw new Error(`[db-guard] DATABASE_URL missing in ${envFile}`);
  }

  // Hard block against touching VFC core DBs
  const forbidden = [/\/vfcfs(\?|$)/i, /ep-red-cell/i, /ep-shiny-base/i];
  for (const pat of forbidden) {
    if (pat.test(url)) {
      throw new Error(
        `[db-guard] BLOCKED: DATABASE_URL matches VFC core DB (${pat}). Crops Map must use its own isolated DB!`
      );
    }
  }

  const isProd =
    envFile.includes("production") ||
    (!/localhost|127\.0\.0\.1/.test(url) && !envFile.includes("staging"));

  if (envFile.includes("production")) {
    const confirm = getArg("confirm");
    if (confirm !== "DEPLOY-PRODUCTION") {
      throw new Error(
        `[db-guard] BLOCKED: Production write requires --confirm DEPLOY-PRODUCTION`
      );
    }
  }

  const hostOnly = url.replace(/^postgresql:\/\/[^@]+@/, "").replace(/\?.*$/, "");
  console.log(`[db-guard] Target (${envFile}): ${hostOnly}`);
  return { envFile, databaseUrl: url, isProd };
}
