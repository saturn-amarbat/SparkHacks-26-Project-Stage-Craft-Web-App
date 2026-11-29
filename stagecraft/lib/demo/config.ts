export const DEMO_SESSION_COOKIE = "stagecraft_demo_session";

export function isDemoFixturesEnabled(): boolean {
  if (process.env.STAGECRAFT_DEMO_FIXTURES !== "true") {
    return false;
  }
  if (
    process.env.VERCEL_ENV === "production" &&
    process.env.ALLOW_PROD_DEMO_FIXTURES !== "true"
  ) {
    return false;
  }
  return true;
}

export function hasConfiguredDemoAccount(): boolean {
  if (isDemoFixturesEnabled()) return true;
  return Boolean(
    process.env.DEMO_USER_EMAIL && process.env.DEMO_USER_PASSWORD,
  );
}
