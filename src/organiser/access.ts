// Who sees the Organiser tab. Emails are compared by SHA-256 hash so the list
// of organisers is not written in plain text in the public repo. This only
// decides whether the tab shows. It is not a security boundary, and the tab
// holds nothing private (the draw maker runs entirely in the browser).
const ORGANISER_EMAIL_HASHES = [
  '86da91e0df271edbbceb74f7c22af5849abb2ee757492b6777ec38376f54d356',
];

export async function isOrganiserEmail(email?: string | null): Promise<boolean> {
  if (!email || !globalThis.crypto?.subtle) return false;
  const bytes = new TextEncoder().encode(email.trim().toLowerCase());
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
  return ORGANISER_EMAIL_HASHES.includes(hex);
}
