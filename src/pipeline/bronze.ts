import type { RawBatch, Source } from './generate';

export interface BronzeRecord {
  record: number;
  source: Source;
  line: number;
  text: string;
  fingerprint: string;
}

/** FNV-1a, a short and fast fingerprint. It spots changed lines, and is not meant for security. */
export function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) hash = Math.imul(hash ^ byte, 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Keeps every line exactly as it arrived, and only adds where it came from. */
export function land({ files }: RawBatch): BronzeRecord[] {
  return files
    .flatMap(({ source, lines }) => lines.map((text, index) => ({ source, line: index + 1, text })))
    .map((item, index) => ({ record: index + 1, ...item, fingerprint: fingerprint(item.text) }));
}
