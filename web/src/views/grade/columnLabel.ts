// Shared column-option label: duplicate LMS headers stay distinguishable
// by their one-based column number.
export function columnLabel(header: string | undefined, index: number): string {
  const text = header?.trim() === "" || header === undefined ? "(blank header)" : header;
  return `${text} — column ${index + 1}`;
}
