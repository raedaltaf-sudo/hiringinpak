/** Checks settings when the server starts, so a bad setup fails at once. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { env } = await import("./config/env");
    env();
  }
}
