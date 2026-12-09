/** Whether `email` is one of the comma-separated `list`, ignoring case and spaces. */
export function isAdminEmail(email: string | null | undefined, list: string): boolean {
  const wanted = email?.trim().toLowerCase();
  if (!wanted) return false;
  return list
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .some((e) => e === wanted);
}
