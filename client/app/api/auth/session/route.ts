import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  BACKEND_URL,
  COOKIE_NAME,
  getAuthToken,
  decodeJwtPayload,
} from "@/app/lib/auth";

/** GET — restore session from the httpOnly cookie */
export async function GET() {
  const token = await getAuthToken();

  if (!token) {
    return NextResponse.json({ user: null });
  }

  const payload = decodeJwtPayload(token);

  if (!payload) {
    const cookieStore = await cookies();
    cookieStore.delete(COOKIE_NAME);
    return NextResponse.json({ user: null });
  }

  // Check expiry
  if (typeof payload.exp === "number" && payload.exp * 1000 < Date.now()) {
    const cookieStore = await cookies();
    cookieStore.delete(COOKIE_NAME);
    return NextResponse.json({ user: null });
  }

  // Verify token and fetch latest user info from backend
  try {
    const res = await fetch(`${BACKEND_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });

    if (res.ok) {
      const user = await res.json();
      return NextResponse.json({ user });
    }

    // Clear cookie when backend rejects token or user no longer exists
    if (res.status === 401 || res.status === 404) {
      const cookieStore = await cookies();
      cookieStore.delete(COOKIE_NAME);
      return NextResponse.json({ user: null });
    }
  } catch (error) {
    console.error("Session proxy error fetching /me:", error);
  }

  return NextResponse.json({
    user: {
      id: payload.id,
      email: payload.email,
      role: payload.role,
      name: payload.name,
    },
  });
}

/** DELETE — delete the user's account, then clear the cookie */
export async function DELETE() {
  const token = await getAuthToken();

  if (!token) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  try {
    const response = await fetch(`${BACKEND_URL}/api/auth/me`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: data.error || "Failed to delete account" },
        { status: response.status },
      );
    }

    const cookieStore = await cookies();
    cookieStore.delete(COOKIE_NAME);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete account proxy error:", error);
    return NextResponse.json(
      { error: "Service unavailable" },
      { status: 503 },
    );
  }
}
