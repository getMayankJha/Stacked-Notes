import { type NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../auth/[...nextauth]/authOptions";
import { UserService } from "@/services/userService";
import { NoteService } from "@/services/noteService";
import { canShareNote } from "@/utils/CheckNoteAccess/share/checkAccess";
import { Note } from "@/models/Note";

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const user = await UserService.findUserByEmail(session.user.email);
    if (!user || !user.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = await req.json();
    const {noteId} = body ;
    const note = await NoteService.getNoteById(noteId, false);
    const hasAccess = canShareNote({ note, user });
    if (!hasAccess) {
      return NextResponse.json({
        message: "You don't have permission to share this note",
        error: "NOT_AUTHORIZED",
        noteId
      }, { status: 403 });
    }
    const response = await NoteService.shareNote(user.id, body, note);
    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    console.error("Error in share note API:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
