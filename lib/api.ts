import { NextResponse } from 'next/server';

/**
 * Wraps a route handler so every failure returns JSON (never an empty 500),
 * with a readable message for the most common setup problem: no database URL.
 */
export function withJsonErrors<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (err: any) {
      const raw = String(err?.message || err);
      const noDb =
        err?.code === 'missing_connection_string' ||
        /connection string|POSTGRES_URL|DATABASE_URL/i.test(raw);
      console.error('[api error]', err);
      return NextResponse.json(
        {
          status: 'error',
          error: noDb
            ? 'Database belum tersambung: POSTGRES_URL belum di-set. Buat database di Vercel (Storage), lalu jalankan "vercel env pull .env.local" dan restart "npm run dev".'
            : `Server error: ${raw}`,
        },
        { status: 500 },
      );
    }
  };
}
