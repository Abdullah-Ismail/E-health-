import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

const PUBLIC_PAGES = ["/", "/login", "/register", "/pharmacies-on-duty"];
// Auth endpoints must stay open; the Stripe webhook authenticates via signature.
// /api/sim/ answers 404 unless SIM_MODE=true (see src/app/api/sim/roster).
// /api/fhir/ authenticates with a facility API key (see src/lib/fhir/server.ts).
// /api/share/view/ is a patient's shared link (the token is the key; see src/lib/sharing.ts).
const PUBLIC_API_PREFIXES = ["/api/auth/", "/api/billing/webhook", "/api/sim/", "/api/fhir/", "/api/share/view/", "/api/pharmacies/on-duty"];
// Pages that check access themselves: /share/<token> (shared link)
const PUBLIC_PAGE_PREFIXES = ["/share/"];

async function verifyJwt(token: string): Promise<{ userId: string; role: string } | null> {
  try {
    const secret = new TextEncoder().encode(process.env.JWT_SECRET);
    const { payload } = await jwtVerify(token, secret);
    return { userId: payload.userId as string, role: payload.role as string };
  } catch {
    return null; // missing, malformed, or expired
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Static assets served from /public (uploads, avatars, images)
  if (/\.(png|jpe?g|gif|svg|webp|ico|pdf|css|js|map|txt|woff2?)$/.test(pathname)) {
    return NextResponse.next();
  }

  if (
    PUBLIC_PAGES.includes(pathname) ||
    PUBLIC_PAGE_PREFIXES.some((p) => pathname.startsWith(p)) ||
    PUBLIC_API_PREFIXES.some((p) => pathname.startsWith(p)) ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon")
  ) {
    return NextResponse.next();
  }

  const token = req.cookies.get("ehealth_token")?.value;
  const payload = token ? await verifyJwt(token) : null;

  const isProtected = pathname.startsWith("/dashboard") || pathname.startsWith("/hospital") || pathname.startsWith("/pharmacy") || pathname.startsWith("/admin") || pathname.startsWith("/api/");

  if (!payload && isProtected) {
    // API calls get a JSON 401; pages get redirected to login with a return path.
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?redirect=${encodeURIComponent(pathname + req.nextUrl.search)}`;
    const res = NextResponse.redirect(url);
    if (token) res.cookies.delete("ehealth_token"); // clear expired token
    return res;
  }

  // Role-based access: only admins may enter /admin
  if (payload && (pathname.startsWith("/admin") || pathname.startsWith("/api/admin"))) {
    if (payload.role !== "admin") {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
      }
      const url = req.nextUrl.clone();
      url.pathname = "/dashboard";
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
