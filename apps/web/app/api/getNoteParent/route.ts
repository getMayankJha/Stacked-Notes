import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/authOptions";
import { UserService } from "@/services/userService";
import { NoteService } from "@/services/noteService";
import { type NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
   
    let user  = await UserService.findOrCreateUserFromSession({
        email: session.user.email || "",
        name: session.user.name || "",
        image: session.user.image || "",
      });
      // Use createdUser as the user for the rest of the handler
      // You may want to assign to 'user' for downstream logic
      
    const rootNotes = await NoteService.getUserRootNotes(String(user.id), user); // pass user object to avoid redundant fetch
    return NextResponse.json(rootNotes, { status: 200 });
  } catch (error) {
    console.error("Error in /api/getNoteParent:", error);
    return NextResponse.json(
      {
        message: "Failed to load notes",
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 },
    );
  }
}
