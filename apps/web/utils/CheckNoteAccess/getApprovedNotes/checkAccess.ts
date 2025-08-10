export function canGetApprovedNotes({ user }) {
  const adminEmails = (process.env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
  return user && user.email && adminEmails.includes(user.email.toLowerCase());
}
