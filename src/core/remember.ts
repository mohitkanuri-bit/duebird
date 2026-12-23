/**
 * Keeps answers that depend on nothing but the text. A school year is a thousand posts, and reading
 * them all again on every tap made old Chromebooks wait for seconds.
 */
export function remember<T>(work: (text: string) => T, most = 5000): (text: string) => T {
  const known = new Map<string, T>();
  return (text) => {
    const old = known.get(text);
    if (old !== undefined) return old;
    const made = work(text);
    // Starting over is simpler than tracking age, and happens about once per several school years.
    if (known.size >= most) known.clear();
    known.set(text, made);
    return made;
  };
}
