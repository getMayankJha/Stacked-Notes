import { type NextRequest, NextResponse } from "next/server";
import { removeNoteAccessForUser, NoteService } from "@/services/noteService";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/authOptions";
import { UserService } from "@/services/userService";
import { checkNoteAccess } from "@/utils/checkNoteAccess";
import { canRemoveShareAccess } from "@/utils/CheckNoteAccess/removeShareAccess/checkAccess";
// POST /api/removeShareAcess
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const user = await UserService.findUserByEmail(session.user.email);
    const userId = user?._id;
    const { noteId } = await req.json();
    if (!user || !userId || !noteId) {
      return NextResponse.json({ error: "Missing userId or noteId" }, { status: 400 });
    }
    const note = await NoteService.getNoteById(noteId, false);
    if (!note) {
      return NextResponse.json({ error: "Note not found" }, { status: 404 });
    }
    const hasAccess = canRemoveShareAccess({ note, user });
    if (!hasAccess) {
      return NextResponse.json({ error: "Forbidden: You do not have permission to remove share access for this note." }, { status: 403 });
    }
    await removeNoteAccessForUser(String(userId), String(noteId)); // pass user and note objects
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}