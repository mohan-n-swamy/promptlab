import { ParsedPrompt } from './types';

/**
 * Reassemble sections into a single prompt string.
 * Respects original format (markdown headers, XML tags, or delimiters).
 */
export function assemblePrompt(parsed: ParsedPrompt, sectionOrder?: string[]): string {
  const orderedSections = sectionOrder
    ? sectionOrder
        .map(name => parsed.sections.find(s => s.name === name))
        .filter((s): s is NonNullable<typeof s> => s != null)
    : parsed.sections;

  switch (parsed.format) {
    case 'markdown':
      return orderedSections
        .map(s => {
          if (s.startMarker) return `${s.startMarker}\n\n${s.content}`;
          if (s.name === 'preamble') return s.content;
          const title = s.name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
          return `## ${title}\n\n${s.content}`;
        })
        .join('\n\n');

    case 'xml':
      return orderedSections
        .map(s => `<section name="${s.name}">\n${s.content}\n</section>`)
        .join('\n\n');

    case 'delimited':
      return orderedSections
        .map(s => {
          if (s.startMarker) {
            const end = s.endMarker ? `\n${s.endMarker}` : '';
            return `${s.startMarker}\n${s.content}${end}`;
          }
          return s.content;
        })
        .join('\n\n');

    default:
      return orderedSections.map(s => s.content).join('\n\n');
  }
}

/**
 * Simple line-based diff between two strings.
 */
export function diffSections(oldContent: string, newContent: string): string {
  const oldLines = new Set(oldContent.split('\n').map(l => l.trim()).filter(Boolean));
  const newLines = new Set(newContent.split('\n').map(l => l.trim()).filter(Boolean));

  const removed: string[] = [];
  const added: string[] = [];

  for (const line of oldLines) {
    if (!newLines.has(line)) removed.push(line);
  }
  for (const line of newLines) {
    if (!oldLines.has(line)) added.push(line);
  }

  const parts: string[] = [];
  if (removed.length > 0) {
    parts.push('REMOVED:');
    for (const l of removed) parts.push(`- ${l}`);
  }
  if (added.length > 0) {
    parts.push('ADDED:');
    for (const l of added) parts.push(`+ ${l}`);
  }

  return parts.length > 0 ? parts.join('\n') : '(no changes)';
}
