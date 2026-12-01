import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { attachDatabasePool } from "@vercel/functions";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

let connectionString = process.env.DATABASE_URL;
if (connectionString && !connectionString.includes("uselibpqcompat=true")) {
  const separator = connectionString.includes("?") ? "&" : "?";
  connectionString = `${connectionString}${separator}uselibpqcompat=true`;
}

const isProduction = process.env.NODE_ENV === "production";

const pool = new Pool({
  connectionString,
  ssl: connectionString?.includes("neon.tech")
    ? { rejectUnauthorized: false }
    : undefined,
  max: isProduction ? 2 : 10,
  idleTimeoutMillis: isProduction ? 10000 : 30000,
  connectionTimeoutMillis: 5000,
});

pool.on("error", (err: Error & { code?: string; syscall?: string }) => {
  if (
    err?.code === "ECONNRESET" ||
    err?.message?.includes("ECONNRESET") ||
    err?.syscall === "read"
  ) {
    return;
  }
  console.error("[PgPool Error]", err);
});

// Drain idle connections cleanly on Vercel Fluid Compute suspend
attachDatabasePool(pool);

const adapter = new PrismaPg(pool);

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    adapter,
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
