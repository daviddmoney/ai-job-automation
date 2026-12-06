export function isSameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");

  if (!origin || !host) return false;

  try {
    const parsedOrigin = new URL(origin);

    if (process.env.NODE_ENV === "production") {
      // Production must require the exact HTTPS origin.
      return parsedOrigin.origin === `https://${host}`;
    }

    // Development may pass through a proxy that changes the
    // internal request protocol while preserving the internal host.
    return (
      parsedOrigin.host === host &&
      (parsedOrigin.protocol === "http:" ||
        parsedOrigin.protocol === "https:")
    );
  } catch {
    return false;
  }
}
