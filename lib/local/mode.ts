/** Local mode: no Supabase, no internet. Data lives in ./.local-data (gitignored). */
export const isLocalMode = () => process.env.NEXT_PUBLIC_LOCAL_MODE === "1";
export const LOCAL_COOKIE = "cf_local_session";
