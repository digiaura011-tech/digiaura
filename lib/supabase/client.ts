import { createBrowserClient } from "@supabase/ssr";

/**
 * Browser Supabase client. Only NEXT_PUBLIC_* variables are read here (they
 * are inlined at build time). Never import the service-role key in this file.
 */
export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY");
  }
  return createBrowserClient(url, anonKey);
}
