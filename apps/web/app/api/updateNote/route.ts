// app/api/updateNote/route.ts
import { NextRequest, NextResponse } from "next/server";
import { NoteService } from "@/services/noteService";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/authOptions";
import { UserService } from "@/services/userService";
import { canUpdateNote } from "@/utils/CheckNoteAccess/updateNote/checkAccess";

export async function PUT(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const user = await UserService.findUserByEmail(session.user.email);
    const userId = user?.id;
    if (!userId) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const body = await req.json();
    const { NoteId, title, parentId, icon } = body;
    if (!title || typeof title !== "string") {
      return NextResponse.json({ message: "Title is required" }, { status: 400 });
    }
    const note = await NoteService.getNoteById(NoteId, false);
    if (!note) {
      return NextResponse.json({ message: "Note data not found in request body" }, { status: 400 });
    }
    if (note.isPublish) {
      return NextResponse.json({ message: "Note is not editable" }, { status: 404 });
    }
    const hasAccess = canUpdateNote({ note, user });
    const isOwner = userId && note.userId.toString() === userId.toString();
    if (!hasAccess ||  ( note?.isRestrictedPage && !isOwner )) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }
    const updateNote = await NoteService.updateNote(NoteId, title, parentId, icon);
    return NextResponse.json(updateNote, { status: 201 });
  } catch (error) {
    console.error("Error updating note:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
