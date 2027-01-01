/**
 * Share target fallback for when the service worker is not running yet.
 * The shared text is deliberately ignored: it must not be handled on the server.
 */
export function POST() {
  return new Response(null, {
    status: 303,
    headers: { Location: "/transactions/new" },
  });
}
