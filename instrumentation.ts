/**
 * Next.js instrumentation hook — runs once when the server starts.
 * Validates the full server environment (lib/env.ts) at boot so a missing or
 * malformed variable fails immediately instead of at first request.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getEnv } = await import("./lib/env");
    getEnv();
  }
}
