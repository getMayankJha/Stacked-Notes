export function canUploadContent({ note, user }) {
  if (note.isPublicNote === true) return true;
  const isOwner = user.id && note.userId && user.id.toString() === note.userId.toString();
  if (note?.isRestrictedPage) return isOwner;
  if (isOwner) return true;
  
  if (Array.isArray(note.sharedWith) && user.id) {
    return note.sharedWith.some(entry => entry.userId && entry.userId.toString() === user.id.toString() && entry.access === 'write');
  }
  return false;
}
