/** Response helpers. Every response goes through secure(). */

const SECURITY_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store",
  // No scripts at all; inline CSS only; images from https (story images).
  "Content-Security-Policy":
    "default-src 'none'; style-src 'unsafe-inline'; img-src https:; " +
    "form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "X-Content-Type-Options": "nosniff",
  // same-origin, not no-referrer: with no-referrer browsers send "Origin: null"
  // on form posts, and the CSRF check in app.ts needs the real origin.
  // Other sites (NASA links, images) still get no referrer.
  "Referrer-Policy": "same-origin",
  "X-Frame-Options": "DENY",
};

export function secure(response: Response): Response {
  const out = new Response(response.body, response);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) out.headers.set(name, value);
  return out;
}

export function htmlResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export function text(body: string, status: number): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
