import { NextResponse } from "next/server";

export async function POST() {
  // 303 so the browser follows the redirect with GET (307 would re-POST to /login)
  const response = NextResponse.redirect(
    new URL("/login", process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
    303
  );
  response.cookies.delete("ehealth_token");
  response.cookies.delete("ehealth_profile");
  return response;
}
