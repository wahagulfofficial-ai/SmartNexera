/** Splits extracted document text into searchable passages that keep their page, sheet or slide. */
export type Chunk = { ref: string; content: string };

const SIZE = 1800;
export const MAX_CHUNKS = 400;

export function chunkDocument(text: string): Chunk[] {
  const sections: Chunk[] = [];
  // Markers written by the text extractor: "[Page 3]", "[Slide 2]", "## Sheet: PPM".
  const marker = /^(?:\[(Page|Slide) (\d+)\]|## (Sheet: .+))$/gm;
  let ref = "Text";
  let at = 0;
  for (const m of text.matchAll(marker)) {
    sections.push({ ref, content: text.slice(at, m.index) });
    ref = (m[3] ?? `${m[1]} ${m[2]}`).slice(0, 160);
    at = m.index + m[0].length;
  }
  sections.push({ ref, content: text.slice(at) });

  const chunks: Chunk[] = [];
  for (const s of sections) {
    let current = "";
    const isSheet = s.ref.startsWith("Sheet: ");
    // Repeat the sheet's first row, so a passage from row 200 still has its headings.
    const heading = isSheet ? s.content.trim().split("\n")[0].slice(0, 400) : "";
    const flush = () => {
      if (current.trim()) {
        const body = current.trim();
        chunks.push({ ref: s.ref, content: heading && !body.startsWith(heading) ? `${heading}\n${body}` : body });
      }
      current = "";
    };
    for (const line of s.content.split("\n")) {
      for (let i = 0; i === 0 || i < line.length; i += SIZE) {
        const part = line.slice(i, i + SIZE);
        if (current && current.length + part.length + 1 > SIZE) flush();
        current += (current ? "\n" : "") + part;
      }
    }
    flush();
  }
  return chunks.slice(0, MAX_CHUNKS);
}
