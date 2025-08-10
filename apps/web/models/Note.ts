import type { ObjectId } from "mongodb";

export interface INote {
  _id?: string | ObjectId;
  id?: string;
  title: string;
  userId: string | ObjectId; // User who owns/created the note (establishes ownership relationship)
  userEmail: string;
  parentId: string | null;
  contentPath: string; // Path to the content file in GitHub
  commitSha: string;
  createdAt: Date;
  updatedAt: Date;
  order?: number;
  children?: Array<{ _id: string; title: string; icon: string; userId?: string; userEmail?: string ,isRestrictedPage?:boolean }>;
  icon: string;
  isPublish: boolean;
  isPublic: 0 | 1 | 2;
  sharedWith: Array<{ email: string ; access: "read" | "write" }>;
  approvalStatus: "pending" | "approved" | "rejected" | "Publish" | "accepted";
  publishedNoteId?: ObjectId | "";
  isPublicNote: boolean;
  isRestrictedPage?:boolean;

  rootParentId?: string | ObjectId;
  tree?: Array<{ _id: string; title: string; icon: string; userId?: string; userEmail?: string; children?: any[]}>;
  imageStatusId?: ObjectId; // Reference to the image status document for images used in this note
  NoteType: 'original' | 'review' | 'approved'; // New field to track the type of the note
}

export class Note implements INote {
  _id?: string | ObjectId;
  id?: string;
  title: string;
  userId: string | ObjectId;
  userEmail: string;
  parentId: string | null;
  contentPath: string;
  commitSha: string;
  createdAt: Date;
  updatedAt: Date;
  order?: number;
  icon: string;
  children?: Array<{ _id: string; title: string; icon: string; userId?: string; userEmail?: string ,isRestrictedPage?:boolean }>;
  isPublish: boolean = false;
  isPublic: 0 | 1 | 2;
  sharedWith: Array<{ email: string ; access: "read" | "write" }>;
  approvalStatus: "pending" | "approved" | "rejected" | "Publish" | "accepted";
  publishedNoteId?: ObjectId | "";
  isPublicNote: boolean;
  isRestrictedPage?:boolean;

  rootParentId?: string | ObjectId;
  tree?: Array<{ _id: string; title: string; icon: string; userId?: string; userEmail?: string; children?: any[] }>;
  imageStatusId?: ObjectId; // Reference to the image status document for images used in this note
  NoteType: 'original' | 'review' | 'approved'; // New field to track the type of the note

  constructor(note: INote) {
    this._id = note._id;
    this.id = note.id;
    this.title = note.title;
    this.userId = note.userId;
    this.userEmail = note.userEmail;
    this.parentId = note.parentId;
    this.contentPath = note.contentPath;
    this.commitSha = note.commitSha;
    this.createdAt = note.createdAt || new Date();
    this.updatedAt = note.updatedAt || new Date();
    this.order = note.order ?? 0;
    this.children = note.children || [];
    this.icon = note.icon || "";
    this.isPublic = note.isPublic ?? 0;
    this.sharedWith = note.sharedWith ?? [];
    this.publishedNoteId = note.publishedNoteId ?? "";
    this.isPublish = note.isPublish || false;
    this.isPublicNote = note.isPublicNote || false;
    this.rootParentId = note.rootParentId;
    this.tree = note.tree;
    this.imageStatusId = note.imageStatusId;
    this.NoteType = note.NoteType;
    this.isRestrictedPage=note.isRestrictedPage;
  }

  // Convert MongoDB _id to string id for response
  static formatNote(note: INote): INote {
    const formattedNote = { ...note };

    if (note._id) {
      formattedNote.id = String(note._id);
    }

    return formattedNote;
  }
}
