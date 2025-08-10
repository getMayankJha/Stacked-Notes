export function canUpdateNote({ note, user }) {
  const isOwner = user.id && note.userId && user.id.toString() === note.userId.toString();
  if (isOwner) return true;
  if(note.isPublic)return true;
  if (Array.isArray(note.sharedWith) && user.id) {
    return note.sharedWith.some(entry => entry.userId && entry.userId.toString() === user.id.toString() && entry.access === 'write');
  }
  return false;
}
