import { ensureDbSchema } from '../src/server/db.ts';

/* Standalone schema migration against the DIRECT (unpooled) Neon URL:
     DATABASE_URL_UNPOOLED=postgresql://...neon.tech/neondb?sslmode=require
   Falls back to DATABASE_URL when the unpooled var is absent.
   Usage: npm run db:migrate */

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED?.trim() || process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error('db:migrate — no DATABASE_URL / DATABASE_URL_UNPOOLED configured');
    process.exit(2);
  }
  // Run against the direct endpoint even if only the pooled URL is available
  process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED?.trim() || url;
  await ensureDbSchema();
  console.log('[db:migrate] pb_platform_state schema verified on', new URL(url).host);
  process.exit(0);
}

main().catch((err) => {
  console.error('[db:migrate] failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
