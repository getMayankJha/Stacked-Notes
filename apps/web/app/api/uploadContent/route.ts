import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/authOptions";
import { UserService } from "@/services/userService";
import { NoteService } from "@/services/noteService";
import { canUploadContent } from "@/utils/CheckNoteAccess/uploadContent/checkAccess";
import { type NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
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
    const pathNameHeader = req.headers.get("x-vercel-pagename");
    if (!pathNameHeader) {
      return NextResponse.json({ message: "Missing path information" }, { status: 400 });
    }
    const pathName = pathNameHeader.split("/");
    const id = pathName[pathName.length - 1];
    if (!id) {
      return NextResponse.json({ message: "Invalid note ID" }, { status: 400 });
    }
    const note = await NoteService.getNoteById(id, false);
    if (!note) {
      return NextResponse.json({ message: "Note data not found in request body" }, { status: 400 });
    }
    if (note.isPublish) {
      return NextResponse.json({ message: "Note is not editable" }, { status: 404 });
    }
    const isOwner = userId && note.userId.toString() === userId.toString();
    const hasAccess = canUploadContent({ note, user });
    if (!hasAccess ||  ( note?.isRestrictedPage && !isOwner )) {
      
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }
    const fileContent = JSON.stringify(body, null, 2);
    const { sha, time } = await NoteService.updateContent(note, fileContent);
    return NextResponse.json({ sha, updatedAt: time }, { status: 200 });
  } catch (err) {
    console.error("POST /api/notes/update error:", err);
    return new Response("Internal Server Error", { status: 500 });
  }
}
