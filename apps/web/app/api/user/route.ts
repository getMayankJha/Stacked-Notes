import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/authOptions";
import { UserService } from "@/services/userService";
import { type NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
      return NextResponse.json({ message: "Unauthorized: No authentication token found", authenticated: false }, { status: 401 });
    }
    const user = await UserService.findUserByEmail(session.user.email);
    if (!user) {
      return NextResponse.json({ message: "Unauthorized: Unable to authenticate user", authenticated: false }, { status: 401 });
    }
    return NextResponse.json({ ...user, authenticated: true }, { status: 200 });
  } catch (error) {
    console.error("Error in user API:", error);
    return NextResponse.json({ message: "Server error", error: error instanceof Error ? error.message : String(error), authenticated: false }, { status: 500 });
  }
}
