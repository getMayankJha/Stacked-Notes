import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
// import { authOptions } from "@";
// This function can be marked `async` if using `await` inside
export async function middleware(request: NextRequest) {
  // Skip authentication check for static files and public routes
  if (
    request.nextUrl.pathname.startsWith("/_next") ||
    request.nextUrl.pathname.startsWith("/api/auth") ||
    request.nextUrl.pathname.startsWith("/static") ||
    request.nextUrl.pathname.includes(".") // Skip files with extensions
  ) {
    return NextResponse.next();
  }
  
  // Check if the user is authenticated for API routes
  if (request.nextUrl.pathname.startsWith("/api/")) {
    const sessionToken =
      request.cookies.get("next-auth.session-token")?.value ||
      request.cookies.get("__Secure-next-auth.session-token")?.value;

    // Check for user headers as an alternative to session tokens
    const userEmail = request.headers.get("x-user-email");
   
    // Allow requests with either session token OR user email header
    if (!sessionToken && !userEmail) {
      // If neither session token nor user email is found, return unauthorized
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    // Let the API route handle actual session validation
    return NextResponse.next();
  }

  // For client-side authentication, we don't need to do anything here
  // as the authentication check is done in the AuthProvider component
  return NextResponse.next();
}

// See "Matching Paths" below to learn more
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
