import { getServerSession } from "next-auth/next";
import { authOptions } from "../../auth/[...nextauth]/authOptions";
import { NoteService } from "@/services/noteService";
import { canReadNote } from "@/utils/CheckNoteAccess/getNote/checkAccess";
import { UserService } from "@/services/userService";
import { type NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);

    if (!session || !session.user?.email) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const user = await UserService.findUserByEmail(session.user.email);
    if (!user) {
      return NextResponse.json({ message: "User not found" }, { status: 404 });
    }

    const { id } = await params;
    const includeContentHeader = req.headers.get("include-content");
    const includeContent = includeContentHeader !== null ? includeContentHeader === "true" : true;
    const contentPathHeader = req.headers.get("content-path");
    const contentPath = contentPathHeader || "";

    if (!id) {
      return NextResponse.json({ message: "Invalid note ID" }, { status: 400 });
    }

    const userId = user.id;

    // Get the note and check if it belongs to the current user
    const note = await NoteService.getNoteById(id, includeContent, contentPath);
    const hasAccess = canReadNote({ note, user });

    if (!hasAccess && !note?.isPublicNote) {
      console.log("not authorised");
      return NextResponse.json(
        {
          message: "You don't have access to this note",
          error: "NOT_AUTHORIZED",
          noteId: id,
          noteTitle: note.title,
        },
        { status: 403 },
      );
    }

    return NextResponse.json(note, { status: 200 });
  } catch (error: unknown) {
    console.error("Error fetching note:", error);

    if (error instanceof Error) {
      if (error.message === "Note not found" || error.message === "Invalid note ID") {
        return NextResponse.json({ message: error.message }, { status: 404 });
      }
    }

    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
