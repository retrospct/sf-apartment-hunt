import { type NextRequest, NextResponse } from "next/server";

/** Single-user gate: HTTP Basic auth against APP_PASSWORD (any username). Disabled when unset. */
export function proxy(req: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password) return NextResponse.next();
  const header = req.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    const decoded = atob(header.slice(6));
    if (decoded.slice(decoded.indexOf(":") + 1) === password) return NextResponse.next();
  }
  return new NextResponse("Authentication required", {
    status: 401,
    headers: { "www-authenticate": 'Basic realm="apartment-tracker"' },
  });
}

export const config = { matcher: "/:path*" };
