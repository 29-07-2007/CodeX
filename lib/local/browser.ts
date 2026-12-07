// Browser-side stand-in for the Supabase auth client (used by the login/signup form in local mode).
async function call(action: "signup" | "login" | "logout", email = "", password = "") {
  const res = await fetch("/api/local/auth", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, email, password }),
  });
  const json = await res.json().catch(() => ({}));
  return res.ok ? { data: { user: json.user, session: { local: true } }, error: null } : { data: { user: null, session: null }, error: new Error(json.error ?? "Something went wrong. Please try again.") };
}

export function createLocalBrowserClient() {
  return {
    auth: {
      signUp: (p: { email: string; password: string }) => call("signup", p.email, p.password),
      signInWithPassword: (p: { email: string; password: string }) => call("login", p.email, p.password),
      signOut: () => call("logout"),
    },
  };
}
