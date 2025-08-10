// app/api/notes/approve/route.ts

import { NextResponse } from "next/server";
import { NoteService } from "@/services/noteService";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/authOptions";
import { UserService } from "@/services/userService";
import { canGiveApproval } from "@/utils/CheckNoteAccess/give-approval/checkAccess";

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const user = await UserService.findUserByEmail(session.user.email);
    if (!user || !user.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!canGiveApproval(user)) {
      return NextResponse.json({ error: "Forbidden: Only admin can give approval." }, { status: 403 });
    }
    const { noteId, approved, email } = await req.json();

    // Basic validation
    if (!noteId || typeof approved !== "boolean" || !email) {
      return NextResponse.json({ error: "noteId, approved (boolean), and email are required" }, { status: 400 });
    }

    const updatedNote = await NoteService.giveApproval(noteId, approved, email);

    return NextResponse.json({
      message: `Note has been ${approved ? "approved" : "rejected"}, email sent to ${email}.`,
      note: updatedNote,
    });
  } catch (err: any) {
    console.error("Error in /api/notes/approve:", err);
    const status = err.message === "Note not found" ? 404 : 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
