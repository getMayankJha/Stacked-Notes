import { canReadNote } from "../getNote/checkAccess";

export function canCreateNote({ user, parentId, parentNote }) {
  if (!parentId) return true;
  const isOwner = user.id && parentNote.userId && user.id.toString() === parentNote.userId.toString();
  if (isOwner) return true;
  if (Array.isArray(parentNote.sharedWith) && user.id) {
    return parentNote.sharedWith.some(entry => entry.userId && entry.userId.toString() === user.id.toString() && entry.access === 'write');
  }
  return false;
}