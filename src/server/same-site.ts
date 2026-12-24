/** Refuses requests that another website made in the person's browser. */
export function fromOurSite(request: Request) {
  const origin = request.headers.get("origin");
  return Boolean(origin && URL.canParse(origin) && new URL(origin).host === request.headers.get("host"));
}
