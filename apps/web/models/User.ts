import type { ObjectId } from "mongodb";
export type NoteAccessType = "read" | "write" | "owner";

export interface IUser {
  _id?: string | ObjectId;
  id?: string;
  email: string;
  name?: string;
  image?: string;
  createdAt: Date;
  updatedAt: Date;


  accessibleNotes?: {
    noteId: ObjectId;
    access: NoteAccessType;
  }[];
}

export class User implements IUser {
  _id?: string | ObjectId;
  id?: string;
  email: string;
  name?: string;
  image?: string;
  createdAt: Date;
  updatedAt: Date;

  accessibleNotes?: {
    noteId: ObjectId;
    access: NoteAccessType;
  }[];

  constructor(user: IUser) {
    this._id = user._id;
    this.id = user.id;
    this.email = user.email;
    this.name = user.name;
    this.image = user.image;
    this.createdAt = user.createdAt || new Date();
    this.updatedAt = user.updatedAt || new Date();
    this.accessibleNotes = user.accessibleNotes || [];
  }

  // Convert MongoDB _id to string id for response
  static formatUser(user: IUser): IUser {
    const formattedUser = { ...user };

    if (user._id) {
      formattedUser.id = String(user._id);
    }

    return formattedUser;
  }
}
