/**
 * Supabase connection details. Both values are public by design (the key is the
 * "publishable" / anon key, protected by row level security), so they are safe
 * to keep in the app. Paste yours from Supabase > Project Settings > API.
 */
export const SUPABASE_URL = "https://hwlsmubcdfparbnbkafu.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_5sE7zOiwGus0gLWyO4Naaw_P7gpaaw1";

export const SUPABASE_CONFIGURED = !SUPABASE_URL.includes("YOUR-PROJECT-REF");
