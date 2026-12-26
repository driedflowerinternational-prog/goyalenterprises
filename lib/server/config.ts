/**
 * Online (Vercel + Supabase) or on this computer (SQLite, no sign-in)?
 * Anything running on Vercel counts as online even if Supabase is not set up yet, so a
 * half-configured deployment shows an error instead of opening without a sign-in.
 */
export const isOnline = () => !!(process.env.VERCEL || process.env.SUPABASE_URL);

export class ConfigError extends Error {}

function setting(...names: string[]) {
  const value = names.map((name) => process.env[name]?.trim()).find(Boolean);
  if (!value) throw new ConfigError(`${names[0]} is not set. Add it to the environment variables and redeploy.`);
  return value;
}

export function onlineConfig() {
  return {
    url: setting("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"),
    publicKey: setting(
      "SUPABASE_PUBLISHABLE_KEY",
      "SUPABASE_ANON_KEY",
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    ),
    secretKey: setting("SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"),
    allowedEmails: setting("ALLOWED_EMAILS")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  };
}
