import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/authOptions";
import { NoteService } from "@/services/noteService";
import { UserService } from "@/services/userService";
import { type NextRequest, NextResponse } from "next/server";
import { canCreateNote } from "@/utils/CheckNoteAccess/createNote/checkAccess";

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const user = await UserService.findUserByEmail(session.user.email);
    if (!user || !user.id) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401});
    }
    const body = await req.json();
    let { title, parentId = null ,noteId ,isRestrictedPage, icon = null, isPublicNote = false} = body;
    
    if(parentId=="") parentId = null;
    
    if (!title || typeof title !== "string") {
      return NextResponse.json({ message: "Title is required" }, { status: 400 });
    }
    let parentNote;
    if (parentId) {
      parentNote = await NoteService.getNoteById(parentId, false);
      if (!parentNote || !canCreateNote({ user, parentId, parentNote })) {
        return NextResponse.json({ message: "Forbidden: You do not have permission to create a child note here." }, { status: 403 });
      }
    }

    const newNote = await NoteService.createNote(noteId, title, user.id, user.email, parentId, icon, isPublicNote, isRestrictedPage, parentNote); // always pass parentNote

    // const newNote = await NoteService.createNote(title, user.id, user.email, parentId, icon, isPublicNote ,isRestrictedPage, );
    return NextResponse.json(newNote, { status: 201 });
  } catch (error) {
    console.log("Error creating note:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
