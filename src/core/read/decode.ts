/**
 * Bytes of a file to text. Old Windows programs save in UTF-16 or Windows-1252, and reading those as
 * UTF-8 gives broken names or nothing at all.
 */
export function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  // No mark at the start, but every second byte is empty: UTF-16 all the same.
  if (bytes.length > 3 && bytes[1] === 0 && bytes[3] === 0)
    return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Not valid UTF-8. Every byte means something in Windows-1252, so nothing is lost.
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
