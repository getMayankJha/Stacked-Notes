import { NoteService } from "@/services/noteService";
import { permanentlyDeleteNote } from "@/lib/note/permanentlyDeleteNote";
import { type NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../auth/[...nextauth]/authOptions";
import { UserService } from "@/services/userService";
import { canDeleteNote } from "@/utils/CheckNoteAccess/deleteNote/checkAccess";

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const user = await UserService.findUserByEmail(session.user.email);
    if (!user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const { id } = await params;
    if (!id) {
      return NextResponse.json({ message: "Missing noteId in URL params" }, { status: 400 });
    }
    const note = await NoteService.getNoteById(id, false, "");
    const hasAccess = canDeleteNote({ note, user });
    if (!hasAccess) {
      return NextResponse.json({
        message: "You don't have permission to delete this note",
        error: "NOT_AUTHORIZED",
        noteId: id,
        noteTitle: note.title,
      }, { status: 403 });
    }
    const result = await permanentlyDeleteNote(id);
    return NextResponse.json({ success: true, deletedIds: result.deletedIds });
  } catch (error: unknown) {
    console.error("Error deleting note:", error);
    return NextResponse.json(
      { message: "Server error", error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
