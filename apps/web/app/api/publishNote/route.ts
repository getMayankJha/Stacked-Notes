import { type NextRequest, NextResponse } from "next/server";
import { NoteService } from "@/services/noteService";
import { getCurrentUser } from "@/lib/auth-helpers";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/authOptions";
import { UserService } from "@/services/userService";
import { canPublishNote } from "@/utils/CheckNoteAccess/publishNote/checkAccess";

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const user = await UserService.findUserByEmail(session.user.email);
    if (!user || !user.id) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const body = await req.json();
    const { id: originalNoteId } = body;
    if (!originalNoteId || typeof originalNoteId !== "string") {
      return NextResponse.json({ message: "Note ID is required" }, { status: 400 });
    }
    const note = await NoteService.getNoteById(originalNoteId, false);
    if (!note) {
      return NextResponse.json({ message: "Note not found" }, { status: 404 });
    }
    const hasAccess = canPublishNote({ note, user });
    if (!hasAccess) {
      return NextResponse.json({ message: "Forbidden: You do not have permission to publish this note." }, { status: 403 });
    }
    const result = await NoteService.createOrUpdatePublishedNote(originalNoteId, note); // pass note object
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error("Error publishing note:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
