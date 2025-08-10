import { getAllDescendantNoteIds } from "@/lib/getAllDescendantNoteIds";
import { createOrUpdateFile, getFileContent } from "@/lib/github";
import clientPromise from "@/lib/mongodb";
import { type INote, Note } from "@/models/Note";
import type { IUser, NoteAccessType } from "@/models/User";
import { UserService } from "@/services/userService";
import { sendEmail } from "@/utils/emailNotification";
import { ObjectId } from "mongodb";
import type { WithId } from "mongodb";
import { defaultEditorContent } from "../lib/content";
import {
  addOrUpdateImageStatus,
  maybeDeleteImageStatus,
} from "../lib/mongo/imageStatus";
import { IImageStatus } from "@/models/ImageStatus";
import { deleteGitHubFiles } from "@/lib/github/deleteGitHubFiles";
import { permanentlyDeleteNote } from "@/lib/note/permanentlyDeleteNote";
import { removeFromTree, splitTree } from "@/lib/note/helpers/removeFromTree";

export interface INoteWithContent extends INote {
  content: string;
  children: Array<{
    _id: string;
    title: string;
    icon: string;
    userId?: string;
    userEmail?: string;
  }>;
}

function isValidObjectId(id: string | undefined | null): id is string {
  return !!id && /^[0-9a-fA-F]{24}$/.test(id);
}

export async function removeNoteAccessFromAdmins(noteId: ObjectId) {
  const client = await clientPromise();
  const db = client.db();
  const usersCollection = db.collection<IUser>("users");
  const notesCollection = db.collection("notes");

  // Step 1: Get admin emails from env
  const adminEmails = process.env.ADMINS?.split(",").map((email) =>
    email.trim(),
  );
  if (!adminEmails || adminEmails.length === 0) {
    throw new Error("No admin emails found in environment variables");
  }

  // Step 2: Find all admin users
  const adminUsers = await usersCollection
    .find({ email: { $in: adminEmails } })
    .toArray();
  const adminUserIds = adminUsers.map((admin) => admin._id);

  if (adminUserIds.length === 0) return;

  // Step 3: Remove noteId from accessibleNotes of all admins
  await usersCollection.updateMany(
    { _id: { $in: adminUserIds } },
    {
      $pull: {
        accessibleNotes: { noteId },
      },
      $set: { updatedAt: new Date() },
    },
  );

  // Step 4: Remove admin entries from note.sharedWith
  await notesCollection.updateOne(
    { _id: noteId },
    {
      $pull: {
        sharedWith: {
          userId: { $in: adminUserIds },
        } as any,
      },

      $set: { updatedAt: new Date() },
    },
  );
}

export async function giveNoteAccessToAdmins(
  noteId: ObjectId,
  access: NoteAccessType,
) {
  const client = await clientPromise();
  const db = client.db();
  const usersCollection = db.collection<IUser>("users");
  const notesCollection = db.collection("notes");

  // Step 1: Get admin emails from env
  const adminEmails = process.env.ADMINS?.split(",").map((email) =>
    email.trim(),
  );
  if (!adminEmails || adminEmails.length === 0) {
    throw new Error("No admin emails found in environment variables");
  }

  // Step 2: Find all admin users
  const adminUsers = await usersCollection
    .find({ email: { $in: adminEmails } })
    .toArray();

  // Step 3: Update accessibleNotes for each admin
  const bulkOps = adminUsers.map((admin) => ({
    updateOne: {
      filter: {
        _id: admin._id,
        "accessibleNotes.noteId": { $ne: noteId },
      },
      update: {
        $push: {
          accessibleNotes: {
            noteId,
            access,
          },
        },
        $set: { updatedAt: new Date() },
      },
    },
  }));

  if (bulkOps.length > 0) {
    await usersCollection.bulkWrite(bulkOps);
  }

  // Step 4: Update note.sharedWith for each admin (by userId)
  const note = await notesCollection.findOne({ _id: noteId });
  if (!note) throw new Error("Note not found");

  const existingSharedUserIds: string[] = (note.sharedWith || []).map(
    (entry: any) => entry.userId.toString(),
  );
//dfas
  const newSharedWithEntries = adminUsers
    .filter((admin) => !existingSharedUserIds.includes(admin._id.toString()))
    .map((admin) => ({
      userId: admin._id,
      access: access, // read/write
    }));

  if (newSharedWithEntries.length > 0) {
    await notesCollection.updateOne(
      { _id: noteId },
      {
        $push: {
          sharedWith: {
            $each: newSharedWithEntries,
          } as any,
        },
        $set: { updatedAt: new Date() },
      },
    );
  }
}

export const NoteService = {
  async createOrUpdatePublishedNote(
    originalNoteId: string,
    originalNoteObj?: INote
  ): Promise<INoteWithContent> {
    const client = await clientPromise();
    const db = client.db();
    const collection = db.collection<INote>("notes");

    const originalObjectId = new ObjectId(originalNoteId);
    const originalNote = originalNoteObj || await collection.findOne({ _id: originalObjectId });
    await collection.updateOne(
      { _id: originalObjectId },
      { $set: { approvalStatus: "pending" } },
    );

    if (!originalNote) throw new Error("Original note not found");

    const originalContent = await NoteService.getNoteContent(
      originalNote.contentPath,
    );

    let publishedNoteId = originalNote.publishedNoteId;
    let publishedNote: INote;
    let isNew = false;

    if (!publishedNoteId) {
      // Create a new ObjectId for the published note
      publishedNoteId = new ObjectId();
      isNew = true;
    }

    const newPath = `docs/notes/${publishedNoteId}.json`;
    const existingPublishedNote = await collection.findOne({
      _id: publishedNoteId,
    });

    const { sha } = await createOrUpdateFile({
      path: newPath,
      content: originalContent,
      message: `${
        existingPublishedNote ? "Update" : "Create"
      } published note: ${originalNote.title}`,
      sha: existingPublishedNote?.commitSha || "",
    });

    publishedNote = {
      ...originalNote,
      _id: publishedNoteId,
      parentId: originalNoteId,
      contentPath: newPath,
      commitSha: sha,
      isPublish: true,
      approvalStatus: "pending",
      createdAt: existingPublishedNote?.createdAt || new Date(),
      updatedAt: new Date(),
      imageStatusId: originalNote.imageStatusId,
      NoteType: "review",
    };

    delete publishedNote.publishedNoteId; // avoid circular reference

    if (isNew) {
      await collection.insertOne(publishedNote);
      await collection.updateOne(
        { _id: originalObjectId },
        { $set: { publishedNoteId } },
      );
    } else {
      await collection.replaceOne({ _id: publishedNoteId }, publishedNote);
    }
    await giveNoteAccessToAdmins(publishedNoteId, "read");

    const adminEmails: string[] = (process.env.ADMINS || "")
      .split(",")
      .map((email) => email.trim())
      .filter(Boolean);

    const approveLink = `${process.env.MAIL_LINK}/${publishedNoteId}`;

    for (const email of adminEmails) {
      sendEmail({
        to: email,
        subject: `Review Required: ${originalNote.title}`,
        html: `
          <html>
            <body style="font-family: Arial, sans-serif; background-color: #f9f9f9; padding: 20px; color: #333;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; margin: auto; background-color: #ffffff; border: 1px solid #e0e0e0; border-radius: 8px;">
                <tr>
                  <td style="padding: 30px;">
                    <h2 style="margin-top: 0; color: #2c3e50;">Note Approval Required</h2>
                    <p style="font-size: 16px;">A new note has been published and requires your approval.</p>
      
                    <p style="font-size: 16px;">
                      <strong>Title:</strong> ${originalNote.title}
                    </p>
      
                    <p style="text-align: center; margin: 30px 0;">
                      <a href="${approveLink}" 
                         style="display: inline-block; padding: 12px 24px; background-color: #4CAF50; color: white; text-decoration: none; border-radius: 5px; font-size: 16px;">
                        Review & Approve Note
                      </a>
                    </p>
      
                    <p style="font-size: 14px; color: #777;">If the button above doesn't work, copy and paste the following link into your browser:</p>
                    <p style="font-size: 14px; color: #555;"><a href="${approveLink}" style="color: #1a73e8;">${approveLink}</a></p>
                    
                    <hr style="margin: 30px 0; border: none; border-top: 1px solid #eee;">
                    <p style="font-size: 12px; color: #aaa;">This is an automated message. Please do not reply.</p>
                  </td>
                </tr>
              </table>
            </body>
          </html>
        `,
      });
    }

    await addOrUpdateImageStatus(
      originalNote.imageStatusId as ObjectId,
      "review",
    );

    if (!publishedNote) {
      throw new Error("publishedNote is undefined");
    }
    if (!publishedNote.imageStatusId) {
      throw new Error("imageStatusId is missing from the note");
    }

    return {
      ...Note.formatNote(publishedNote),
      content: originalContent,
      children: [],
    };
  },

  async giveApproval(
    noteId: string,
    approved: boolean,
    email: string,
  ): Promise<INote & { content?: string; githubRawUrl?: string }> {
    // 1. Validate noteId
    if (!/^[0-9a-fA-F]{24}$/.test(noteId)) {
      throw new Error("Invalid noteId format");
    }
    const _noteId = new ObjectId(noteId);
    // 2. Connect to DB and update approval status
    const client = await clientPromise();
    const db = client.db();
    const notesCollection = db.collection<INote>("notes");
    const approvedCollection = db.collection("approved");

    const newStatus: "approved" | "rejected" = approved
      ? "approved"
      : "rejected";

    const updatedNote = await notesCollection.findOneAndUpdate(
      { _id: _noteId },
      { $set: { approvalStatus: newStatus, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!updatedNote) {
      throw new Error("Note not found");
    }
    if (updatedNote.parentId) {
      const parentObjectId = new ObjectId(updatedNote.parentId);
      const res = await notesCollection.findOneAndUpdate(
        { _id: parentObjectId },
        {
          $set: {
            approvalStatus: newStatus,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
    }

    // const updatedNote = updatedNoteResult.value;
    const noteTitle = updatedNote.title;

    // 3. Send approval/rejection email
    const subject = approved
      ? `✅ Your note "${noteTitle}" has been approved`
      : `❌ Your note "${noteTitle}" has been rejected`;

    const htmlBody = `
    <div style="font-family: Arial, sans-serif; color: #333; line-height: 1.6; padding: 20px;">
      <h2 style="color: ${
        approved ? "#28a745" : "#dc3545"
      }; margin-bottom: 10px;">
        ${approved ? "Note Approved ✅" : "Note Rejected ❌"}
      </h2>
      
      <p>Dear User,</p>
  
      <p>Your note titled <strong>"${noteTitle}"</strong> has been 
        <strong style="color: ${approved ? "#28a745" : "#dc3545"};">
          ${approved ? "APPROVED" : "REJECTED"}
        </strong>.
      </p>
  
      ${
        approved
          ? `<p>✅ You may now proceed with publishing or sharing the note as needed.</p>`
          : `<p>❌ Please review the content and make the necessary changes before resubmitting.</p>`
      }
  
      <p style="margin-top: 30px;">Best regards,<br /><strong>The Editorial Team</strong></p>
      
      <hr style="margin: 40px 0; border: none; border-top: 1px solid #ddd;" />
      <small style="color: #777;">This is an automated message. Please do not reply to this email.</small>
    </div>
  `;

    sendEmail({ to: email, subject, html: htmlBody });

    // If rejected, check for orphaned node and clean up if needed

    let githubRawUrl: string | undefined = "";

    // 4. If approved, create published note
    let publishedNote;
    if (approved) {
      // 5. Check if published note already exists (by parentId)
      const existingPublishedNote = await notesCollection.findOne({
        parentId: updatedNote._id as string,
        isPublish: true,
      });

      const { content: fileContent } = await getFileContent(
        updatedNote.contentPath,
      );

      let publishedNoteId: ObjectId | string;
      let isNew = false;
      publishedNote = existingPublishedNote ?? {
        title: updatedNote.title,
        userId: updatedNote.userId,
        userEmail: updatedNote.userEmail,
        parentId: updatedNote._id as string,
        contentPath: "", // will be set
        commitSha: "", // will be set
        createdAt: new Date(),
        updatedAt: new Date(),
        icon: updatedNote.icon,
        children: [],
        isPublish: true,
        isPublic: 1,
        sharedWith: [],
        approvalStatus: "accepted",
        imageStatusId: updatedNote.imageStatusId,
        NoteType: "approved",
        isPublicNote: updatedNote.isPublicNote,
      };

      if (!existingPublishedNote) {
        // Insert new published note
        const insertResult = await notesCollection.insertOne(publishedNote);
        publishedNoteId = insertResult.insertedId;
        isNew = true;
      } else {
        publishedNoteId = existingPublishedNote._id;
      }

      // 6. Push to GitHub
      const githubPath = `docs/notes/${publishedNoteId.toString()}.json`;
      const { sha: newSha } = await createOrUpdateFile({
        path: githubPath,
        content: fileContent,
        message: `Publish note ${updatedNote.title}`,
        branch: "main",
        sha: publishedNote.commitSha || "",
      });

      // 7. Update GitHub info in published note
      await notesCollection.updateOne(
        { _id: publishedNoteId },
        {
          $set: {
            contentPath: githubPath,
            commitSha: newSha,
            approvalStatus: "accepted",
            updatedAt: new Date(),
            icon: updatedNote.icon,
            NoteType: "approved",
            imageStatusId: updatedNote.imageStatusId,
          },
        },
      );

      // 8. Build GitHub raw URL
      const owner = process.env.GITHUB_USERNAME || "";
      const repo = process.env.GITHUB_REPO || "";
      const branch = "main";
      githubRawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${githubPath}`;

      // Store in approved collection if approved
      if (approved && githubRawUrl) {
        const collection = db.collection<IUser>("users");
        const user = await collection.findOne({ email });
        const Author = user?.name;
        await approvedCollection.insertOne({
          noteId: _noteId,
          githubRawUrl,
          Author: Author,
          title: updatedNote.title,
          userEmail: updatedNote.userEmail,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }
      console.log("approved");
      await addOrUpdateImageStatus(
        new ObjectId(String(updatedNote.imageStatusId)),
        "approved",
      );
    }

    if (!updatedNote) {
      throw new Error("updatedNote is undefined");
    }
    if (!updatedNote.imageStatusId) {
      throw new Error("imageStatusId is missing from the note");
    }
    let finalNote;
    //accepeted or rejected we will check if its original exists then okayty if not then we will delete it
    if (await NoteService.handleRejectedNoteCleanup(noteId)) {
      return { ...finalNote, githubRawUrl };
    }

    // 5. Return original note info with content (and optional raw GitHub URL)
    finalNote = await NoteService.getNoteById(noteId, true, "");
    return { ...finalNote, githubRawUrl };
  },

  async createNote(
    noteId: string,
    title: string,
    userId: string,
    userEmail: string,
    parentId?: string,
    icon?: string,
    isPublicNote?: boolean,
    isRestrictedPage?: boolean,
    parentNote?: any, // Accept parentNote as an optional argument
  ): Promise<
    INoteWithContent | { parent: INoteWithContent; child: INoteWithContent }
  > {
    const client = await clientPromise();
    const db = client.db();
    const collection = db.collection<INote>("notes");

    // 1. Pre-generate ObjectId
    const newId = new ObjectId(noteId);

    // 2. Use ObjectId in path
    const contentPath = `docs/notes/${newId.toHexString()}.json`;

    // 3. Check if this is a child note
    let parent: WithId<INote> | null = null;
    let parentObjectId: ObjectId | null = null;
    let rootParentId: string | ObjectId | undefined = undefined;
    let rootNote: WithId<INote> | null = null;

    if (parentId) {
      try {
        parentObjectId = new ObjectId(parentId);
        parent =
          parentNote || (await collection.findOne({ _id: parentObjectId }));
        if (!parent) {
          throw new Error("Parent note not found");
        }
        // Determine rootParentId
        rootParentId = parent.rootParentId || parent._id;
        // Fetch the root note
        rootNote = await collection.findOne({ _id: rootParentId });
        if (!rootNote) {
          throw new Error("Root note not found");
        }
      } catch (error) {
        throw new Error("Invalid parent ID");
      }
    }
    const defaultContent = JSON.stringify(defaultEditorContent, null, 2);
    // 4. Create file in GitHub
    const { sha } = await createOrUpdateFile({
      path: contentPath,
      content: defaultContent,
      message: parentId
        ? `Create child note: ${title}`
        : `Create new note: ${title}`,
    });
    // const inheritedIsPublicNote = parent?.isPublicNote ?? isPublicNote ?? false;

    // 5. Insert into MongoDB with userId
    let userObjectId: ObjectId;
    try {
      userObjectId = new ObjectId(String(userId));
    } catch (error) {
      throw new Error("Invalid user ID");
    }

    const siblingsQuery = parentId
      ? { parentId }
      : { parentId: null, userId: userObjectId };
    const lastSibling = await collection
      .find(siblingsQuery)
      .sort({ order: -1 })
      .limit(1)
      .next();
    const order = lastSibling?.order !== undefined ? lastSibling.order + 1 : 0;

    // Pre-generate imageStatusId
    const imageStatusId = new ObjectId();

    const newNote: INote = {
      _id: newId,
      title,
      userId: userObjectId,
      userEmail: userEmail,
      parentId: parentId || null,
      contentPath,
      commitSha: sha,
      createdAt: new Date(),
      updatedAt: new Date(),
      order,
      children: [],
      icon: icon || "",
      isPublish: false,
      isPublic: 0, // 👈 Safe casting or fallback
      sharedWith: parent?.sharedWith || [], //COPY sharedWith from parent
      approvalStatus: "Publish",
      isPublicNote: isPublicNote as boolean,
      rootParentId: rootParentId,
      NoteType: "original",
      isRestrictedPage: (isRestrictedPage as boolean) || false,
      imageStatusId, // set at insert time
    };

    // If root note, set tree to itself as the root node
    if (!parentId) {
      newNote.tree = [
        {
          _id: newId.toString(),
          title,
          icon: icon || "",
          userId: userId,
          userEmail: userEmail,
          children: [],
        },
      ];
      // Only insert the note if root
      await collection.insertOne(newNote);
    } else {
      // Ensure parentObjectId and rootParentId are not null
      if (!parentObjectId || !rootParentId || !rootNote) {
        throw new Error("Parent or root note not found");
      }
      // If child, use bulkWrite for note insert, parent update, and root update
      const bulkOps = [
        { insertOne: { document: newNote } },
        {
          updateOne: {
            filter: { _id: parentObjectId },
            update: {
              $push: {
                children: {
                  _id: newId.toString(),
                  title: title,
                  icon: icon || "",
                  userId: userId,
                  userEmail: userEmail,
                  isRestrictedPage: isRestrictedPage,
                },
              },
              $set: { updatedAt: new Date() },
            },
          },
        },
        {
          updateOne: {
            filter: { _id: rootParentId },
            update: {
              $set: {
                tree: NoteService.addToTree(rootNote.tree || [], parentId, {
                  _id: newId.toString(),
                  title: title,
                  icon: icon || "",
                  userId: userId,
                  userEmail: userEmail,
                  children: [],
                }),
                updatedAt: new Date(),
              },
            },
          },
        },
      ];
      await collection.bulkWrite(bulkOps);
    }

    // Insert the image status with the pre-generated id
    const imageStatus: IImageStatus = {
      _id: imageStatusId, // set the _id explicitly
      originalNoteId: newId,
      imageUrl: `docs/notes/${newId}/images/`,
      isCreatedUsed: true,
      isPublishedUsed: false,
      isApprovedUsed: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      noteType: "original",
    };
    await db.collection("imageStatus").insertOne(imageStatus);

    // 6. Fetch content from GitHub
     const content = await NoteService.getNoteContent(contentPath);

    const formattedNote = {
      ...Note.formatNote(newNote),
      content,
      children: [],
    };

    // 7. If this is a child note, update the parent and root's tree
    // if (parentId && parentObjectId && rootNote) {
    //   // Update parent's children and updatedAt
    //   await collection.updateOne(
    //     { _id: parentObjectId },
    //     {
    //       $push: {
    //         children: {
    //           _id: newId.toString(),
    //           title: title,
    //           icon: icon || "",
    //           userId: userId,
    //           userEmail: userEmail,
    //           isRestrictedPage: isRestrictedPage,
    //         },
    //       },
    //       $set: { updatedAt: new Date() },
    //     },
    //   );

    //   // Update the root note's tree
    //   const updatedTree = NoteService.addToTree(rootNote.tree || [], parentId, {
    //     _id: newId.toString(),
    //     title: title,
    //     icon: icon || "",
    //     userId: userId,
    //     userEmail: userEmail,
    //     children: [],
    //   });
    //   await collection.updateOne(
    //     { _id: rootParentId },
    //     { $set: { tree: updatedTree, updatedAt: new Date() } },
    //   );

    //   // Get the updated parent with children
    //   const updatedParent = await NoteService.getNoteById(parentId, false, "");

    //   return {
    //     parent: updatedParent,
    //     child: formattedNote,
    //   };
    // }

    // For root notes, just return the note
    return formattedNote;
  },

  // Helper: Recursively add a child to the tree
  addToTree(tree: any[], parentId: string, newChild: any): any[] {
    return tree.map((node) => {
      if (node._id === parentId) {
        // Ensure children array exists
        const children = Array.isArray(node.children) ? node.children : [];
        return {
          ...node,
          children: [...children, newChild],
        };
      } else if (Array.isArray(node.children) && node.children.length > 0) {
        return {
          ...node,
          children: this.addToTree(node.children, parentId, newChild),
        };
      } else {
        return node;
      }
    });
  },

  async getNoteById(
    id: string,
    includeContent: boolean,
    contentPath: string = "",
  ): Promise<INoteWithContent> {
    let content = "";
    let note;
    let formattedChildren: {
      _id: string;
      title: string;
      icon: string;
      userId?: string | undefined;
      userEmail?: string | undefined;
    }[] = [];
    if (!includeContent || contentPath === "") {
      const client = await clientPromise();
      const db = client.db();
      const collection = db.collection<INote>("notes");

      let noteObjectId: ObjectId;
      try {
        noteObjectId = new ObjectId(id);
      } catch (error) {
        throw new Error("Invalid note ID");
      }

      // Get the note metadata from MongoDB
      note = await collection.findOne({ _id: noteObjectId });
      if (!note) {
        throw new Error("Note not found");
      }

      // Get direct children (first level only) with user information
      formattedChildren = (note.children || []).map((child) => ({
        _id: child._id.toString(),
        title: child.title,
        icon: child.icon || "",
        userId: child.userId,
        userEmail: child.userEmail,
        isRestrictedPage: child.isRestrictedPage,
      }));
      contentPath = note.contentPath;
    }

    if (includeContent) {
      // Fetch from GitHub using provided contentPath
      content = await NoteService.getNoteContent(contentPath);
    }
    return {
      ...Note.formatNote(note),
      content,
      children: formattedChildren,
    };
  },

  async getUserRootNotes(userId: string, userObj?: IUser): Promise<Array<INoteWithContent>> {
    const client = await clientPromise();
    const db = client.db();
    const notesCollection = db.collection<INote>("notes");
    const usersCollection = db.collection<IUser>("users");

    let userObjectId: ObjectId;
    try {
      userObjectId = new ObjectId(userId);
    } catch (error) {
      throw new Error("Invalid user ID");
    }

    // Use provided user object if available, otherwise fetch from DB
    const user = userObj || await usersCollection.findOne({ _id: userObjectId });

    if (!user) {
      throw new Error("User not found");
    }

    // Check if user is admin
    const adminEmails = process.env.ADMINS ? process.env.ADMINS.split(",") : [];
    const isAdmin = adminEmails.includes(user.email);

    // Extract accessible noteIds (if any)
    const accessibleNoteIds: ObjectId[] =
      user.accessibleNotes?.map((entry) => entry.noteId) ?? [];

    const orConditions = [
      { parentId: null, userId: userObjectId },
      ...(accessibleNoteIds.length > 0 ? [{ _id: { $in: accessibleNoteIds } }] : []),
      { isPublicNote: true, parentId: null },
      ...(isAdmin ? [{ approvalStatus: { $in: ["accepted"] as INote["approvalStatus"][] } }] : [])
    ];
    const allNotes = await notesCollection.find({ $or: orConditions }).toArray();
    // Deduplicate by _id as before
    const combinedNotesMap = new Map<string, INote>();
    allNotes.forEach((note) => {
      if (note._id) {
        combinedNotesMap.set(note._id.toString(), note);
      }
    });

    // Format notes for response and populate children with user information
    const notesWithChildren = Array.from(combinedNotesMap.values())
      .map((note) => ({
        ...Note.formatNote(note),
        content: "", // Empty content for root notes list
        children: note.children || [], // Use existing children array
      }))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    return notesWithChildren;
  },

  async getNoteContent(contentPath: string): Promise<string> {
    try {
      const { content } = await getFileContent(contentPath);
      return content;
    } catch (error) {
      console.error("Error getting note content from GitHub:", error);
      return "";
    }
  },

  async updateContent(
    note,
    content: string,
  ): Promise<{ sha: string; time: Date }> {
    const client = await clientPromise();
    const db = client.db();
    const collection = db.collection<INote>("notes");

    const { sha } = await createOrUpdateFile({
      path: note.contentPath,
      content,
      message: `Update content for note: ${note.title}`,
      sha: note.commitSha,
    });
    const time = new Date();
    await collection.updateOne(
      { _id: note._id },
      {
        $set: {
          commitSha: sha,
          approvalStatus: "Publish",
          updatedAt: time,
        },
      },
    );

    return { sha, time };
  },

  async updateNote(
    NoteId: string,
    title: string,
    parentId?: string,
    icon?: string,
  ): Promise<INote> {
    const client = await clientPromise();
    const db = client.db();
    const collection = db.collection<INote>("notes");

    let noteObjectId: ObjectId;
    try {
      noteObjectId = new ObjectId(NoteId);
    } catch {
      throw new Error("Invalid note ID");
    }

    await collection.updateOne(
      { _id: noteObjectId },
      {
        $set: {
          title,
          icon: icon,
          updatedAt: new Date(),
        },
      },
    );

    if (parentId && parentId !== "") {
      await collection.updateOne(
        {
          _id: new ObjectId(parentId),
          "children._id": NoteId,
        },
        {
          $set: {
            "children.$.title": title,
            "children.$.icon": icon,
          },
        },
      );
    }
    const updatedNote = await collection.findOne({ _id: noteObjectId });
    if (!updatedNote) {
      throw new Error("Failed to retrieve updated note");
    }
    return updatedNote;
  },

  async shareNote(
    userId: string,
    body: Record<string, unknown>,
    noteArg?: any,
  ) {
    const { noteId, isPublic, sharedWith } = body as {
      noteId: string;
      isPublic?: number;
      sharedWith: Array<{ email: string; permission: string }>;
    };

    if (!noteId || !isValidObjectId(noteId)) {
      throw new Error("Invalid or missing noteId");
    }

    const client = await clientPromise();
    const db = client.db();
    const collection = db.collection<INote>("notes");
    const usersCollection = db.collection<IUser>("users");

    // Use the provided note if available, otherwise fetch from DB
    const note =
      noteArg ||
      (await collection.findOne({
        _id: new ObjectId(noteId),
        userId: new ObjectId(userId),
      }));

    if (!note) {
      throw new Error("Note not found or not authorized");
    }

    const updateFields: Partial<INote> = {};
    if (typeof isPublic === "number" && [0, 1, 2].includes(isPublic)) {
      updateFields.isPublic = isPublic as 0 | 1 | 2;
    }

    const existingSharedWith = note.sharedWith || [];
    const link = `${process.env.MAIL_LINK}/${note._id}`;

    for (const entry of sharedWith) {
      let user = await UserService.findUserByEmail(entry.email);
      if (!user) {
        user = await UserService.createUser({ email: entry.email });
      }
      const subject = "📄 A Note Has Been Shared With You";
      const htmlBody = `
    <div style="font-family: Arial, sans-serif; color: #333; padding: 20px; line-height: 1.6;">
      <h2 style="color: #007bff;">📄 Note Shared</h2>
      
      <p>Hello,</p>
      
      <p>You've been granted access to a new note.</p>

      <p>
        You can view the note using the link below:
        <br />
        <a href="${link}" style="display: inline-block; margin-top: 10px; padding: 10px 15px; background-color: #007bff; color: #fff; text-decoration: none; border-radius: 5px;">
          🔗 View Note
        </a>
      </p>

      <p>If the button doesn't work, you can also copy and paste this link into your browser:</p>
      <p style="background-color: #f4f4f4; padding: 10px; border-left: 4px solid #007bff; word-break: break-all;">${link}</p>

      <p style="margin-top: 30px;">Best regards,<br /><strong>The BQ Notes Team</strong></p>

      <hr style="margin: 40px 0; border: none; border-top: 1px solid #ddd;" />
      <small style="color: #777;">This is an automated message. Please do not reply to this email.</small>
    </div>
  `;
      sendEmail({
        to: entry.email,
        subject: subject,
        html: htmlBody,
      });

      const userIdToAdd = user.id;
      const existingIndex = existingSharedWith.findIndex(
        (e) => String(e.email) === String(entry.email),
      );

      if (existingIndex >= 0 && existingSharedWith[existingIndex]) {
        existingSharedWith[existingIndex]!.access =
          entry.permission === "write" ? "write" : "read";
      } else {
        existingSharedWith.push({
          email: entry.email || "",
          access: entry.permission === "write" ? "write" : "read",
        });
      }

      const accessEntry = {
        noteId: new ObjectId(noteId),
        access: (entry.permission === "write"
          ? "write"
          : "read") as NoteAccessType,
      };

      const userObjectId = new ObjectId(userIdToAdd);
      await usersCollection.updateOne(
        {
          _id: userObjectId,
          "accessibleNotes.noteId": { $ne: accessEntry.noteId },
        },
        { $push: { accessibleNotes: accessEntry } },
      );

      await usersCollection.updateOne(
        { _id: userObjectId, "accessibleNotes.noteId": accessEntry.noteId },
        { $set: { "accessibleNotes.$.access": accessEntry.access } },
      );
    }

    updateFields.sharedWith = existingSharedWith;
    await collection.updateOne(
      { _id: new ObjectId(noteId) },
      { $set: updateFields },
    );

    // Propagate to descendants
    const descendantNoteIds = await getAllDescendantNoteIds(
      new ObjectId(noteId),
    );
    const notesCollection = db.collection<INote>("notes");

    for (const descNoteId of descendantNoteIds) {
      const descNote = await notesCollection.findOne({ _id: descNoteId });
      if (!descNote) continue;

      const currentSharedWith = [...(descNote.sharedWith || [])];

      for (const entry of sharedWith) {
        const user = await UserService.findUserByEmail(entry.email);
        if (!user) continue;

        const userIdToAdd = user.id;
        const existingIndex = currentSharedWith.findIndex(
          (e) => String(e.email) === String(entry.email),
        );

        const accessLevel = entry.permission === "write" ? "write" : "read";

        if (existingIndex >= 0 && currentSharedWith[existingIndex]) {
          currentSharedWith[existingIndex]!.access = accessLevel;
        } else {
          currentSharedWith.push({
            email: entry.email || "",
            access: accessLevel,
          });
        }
      }

      await notesCollection.updateOne(
        { _id: descNoteId },
        { $set: { sharedWith: currentSharedWith } },
      );
    }

    return { message: "Note sharing settings updated" };
  },

  /**
   * Utility: If a rejected note's original node (parentId) does not exist, delete the rejected note as well.
   */
  async handleRejectedNoteCleanup(rejectedNoteId: string) {
    const client = await clientPromise();
    const db = client.db();
    const notesCollection = db.collection("notes");
    const rejectedNote = await notesCollection.findOne({
      _id: new ObjectId(rejectedNoteId),
    });
    if (rejectedNote) {
      const originalNode = rejectedNote.parentId
        ? await notesCollection.findOne({
            _id: new ObjectId(String(rejectedNote.parentId)),
          })
        : null;
      if (!originalNode) {
        // The original node is gone, so delete the rejected node as well
        await permanentlyDeleteNote(rejectedNote._id.toString());
        return true;
      }
    }
    return false;
  },
  async reorderRootNotes(userId: string, orderedIds: string[]) {
    const client = await clientPromise();
    const db = client.db();
    const collection = db.collection<INote>("notes");
    const userObjectId = new ObjectId(userId);
    const bulk = orderedIds.map((id, index) => ({
      updateOne: {
        filter: { _id: new ObjectId(id), userId: userObjectId, parentId: null },
        update: { $set: { order: index, updatedAt: new Date() } },
      },
    }));
    if (bulk.length > 0) {
      await collection.bulkWrite(bulk);
    }
    return { message: "order updated" };
  },

  async updateIsPublicNote(
    noteId: string,
    isPublicNote: boolean,
    isRestrictedPage: boolean,
    noteArg?: any,
  ): Promise<INote> {
    const client = await clientPromise();
    const db = client.db();
    const collection = db.collection<INote>("notes");

    let noteObjectId: ObjectId;
    try {
      noteObjectId = new ObjectId(noteId);
    } catch {
      throw new Error("Invalid note ID");
    }

    // Use the provided note if available, otherwise fetch from DB
    const note = noteArg || (await collection.findOne({ _id: noteObjectId }));
    if (!note) throw new Error("Note not found");

    // If the note is not a root, split the tree
    if (note.parentId) {
      // Remove from parent's children
      await collection.updateOne(
        { _id: new ObjectId(note.parentId) },
        { $pull: { children: { _id: noteId } } },
      );

      // Find the root note
      const rootId = note.rootParentId
        ? new ObjectId(String(note.rootParentId))
        : new ObjectId(String(note._id));
      const rootNote = await collection.findOne({ _id: rootId });
      if (rootNote && Array.isArray(rootNote.tree)) {
        // Split the tree
        const { remainingTree, removedSubtree } = splitTree(
          rootNote.tree,
          noteId,
        );
        // Update root's tree
        await collection.updateOne(
          { _id: rootId },
          { $set: { tree: remainingTree } },
        );
        // Update this note's tree to the removed subtree (as array)
        if (removedSubtree) {
          await collection.updateOne(
            { _id: noteObjectId },
            {
              $set: {
                parentId: null,
                rootParentId: String(noteId),
                tree: [removedSubtree],
              },
            },
          );
        }
      }

      // Update all descendants' rootParentId to this note's _id
      const descendantIds = await getAllDescendantNoteIds(noteObjectId);
      if (descendantIds.length > 0) {
        await collection.updateMany(
          { _id: { $in: descendantIds } },
          { $set: { rootParentId: String(noteId) } },
        );
      }
    }

    // Now update isPublicNote and publishedNoteId for this note and all descendants
    await collection.updateOne(
      { _id: noteObjectId },
      {
        $set: {
          isPublicNote,
          isRestrictedPage,
          updatedAt: new Date(),
          publishedNoteId: "",
        },
      },
    );

    const descendantIds = await getAllDescendantNoteIds(noteObjectId);
    if (descendantIds.length > 0) {
      await collection.updateMany(
        { _id: { $in: descendantIds } },
        {
          $set: {
            isPublicNote,
            isRestrictedPage,
            updatedAt: new Date(),
            publishedNoteId: "",
          },
        },
      );
    }

    const updatedNote = await collection.findOne({ _id: noteObjectId });
    if (!updatedNote) {
      throw new Error("Failed to retrieve updated note");
    }
    return updatedNote;
  },
};

// Utility to extract image URLs from HTML content

/**
 * Removes a note's access for a specific user.
 * @param userId - The user's ID (string or ObjectId string)
 * @param noteId - The note's ID (string or ObjectId string)
 */
export async function removeNoteAccessForUser(userId: string, noteId: string) {
  const client = await clientPromise();
  const db = client.db();
  const usersCollection = db.collection("users");
  const notesCollection = db.collection("notes");
  const userObjectId = new ObjectId(userId);
  const noteObjectId = new ObjectId(noteId);
  // Remove noteId from user's accessibleNotes
  await usersCollection.updateOne(
    { _id: userObjectId },
    {
      $pull: { accessibleNotes: { noteId: noteObjectId } } as any,
      $set: { updatedAt: new Date() },
    },
  );

  // Remove user from note's sharedWith
  await notesCollection.updateOne(
    { _id: noteObjectId },
    {
      $pull: { sharedWith: { userId } } as any,
      $set: { updatedAt: new Date() },
    },
  );
}
