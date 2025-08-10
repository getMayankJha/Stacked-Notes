import { NextRequest, NextResponse } from "next/server";
import { NoteService } from "@/services/noteService";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/authOptions";
import { UserService } from "@/services/userService";
import { canTogglePublicNote } from "@/utils/CheckNoteAccess/togglePublicNote/checkAccess";

export async function PUT(req: NextRequest) {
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
    const { noteId, isPublicNote, isRestrictedPage } = body;

    if (!noteId || typeof isPublicNote !== "boolean" || typeof isRestrictedPage !== "boolean") {
      return NextResponse.json({ message: "noteId, isPublicNote, and isRestrictedPage (boolean) are required" }, { status: 400 });
    }

    const note = await NoteService.getNoteById(noteId, false);
    if (!note) {
      return NextResponse.json({ message: "Note not found" }, { status: 404 });
    }

    const hasAccess = canTogglePublicNote({ note, user });

    if (!hasAccess) {
      return NextResponse.json({ message: "Forbidden: You do not have permission to toggle public status for this note." }, { status: 403 });
    }

    const updatedNote = await NoteService.updateIsPublicNote(noteId, isPublicNote, isRestrictedPage, note);
    return NextResponse.json(updatedNote, { status: 200 });
  } catch (error) {
    console.error("Error toggling isPublicNote:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
} 