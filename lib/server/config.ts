/**
 * Online (Vercel + Supabase) or on this computer (SQLite, no sign-in)?
 * Anything running on Vercel counts as online even if Supabase is not set up yet, so a
 * half-configured deployment shows an error instead of opening without a sign-in.
 */
export const isOnline = () => !!(process.env.VERCEL || process.env.SUPABASE_URL);

export class ConfigError extends Error {}

/** Forgives values pasted with surrounding spaces or quotes. */
const clean = (value?: string) => value?.trim().replace(/^(["'])(.*)\1$/, "$2").trim();

function setting(...names: string[]) {
  const value = names.map((name) => clean(process.env[name])).find(Boolean);
  if (!value) throw new ConfigError(`${names[0]} is not set. Add it to the environment variables and redeploy.`);
  return value;
}

/** Keeps only https://<project>.supabase.co if a longer API address was pasted. */
function projectUrl(value: string) {
  try {
    return new URL(value).origin;
  } catch {
    throw new ConfigError("SUPABASE_URL is not a valid address. It should look like https://abcd1234.supabase.co");
  }
}

export function onlineConfig() {
  return {
    url: projectUrl(setting("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL")),
    publicKey: setting(
      "SUPABASE_PUBLISHABLE_KEY",
      "SUPABASE_ANON_KEY",
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    ),
    secretKey: setting("SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"),
    allowedEmails: setting("ALLOWED_EMAILS")
      .split(",")
      .map((email) => clean(email)!.toLowerCase())
      .filter(Boolean),
  };
}
