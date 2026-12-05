/** Public configuration. Only NEXT_PUBLIC_* values are read here; no secrets reach the browser bundle. */
export function publicConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const functionsUrl = process.env.NEXT_PUBLIC_FUNCTIONS_URL;
  if (!url || !key || !functionsUrl) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_FUNCTIONS_URL',
    );
  }
  return { url, key, functionsUrl };
}
