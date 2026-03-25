import * as fs from 'fs';
import { PromptSection, ParsedPrompt } from './types';

export interface ParserOptions {
  format: 'markdown' | 'xml' | 'delimited' | 'auto';
  delimiters?: {
    start: string;
    end: string | null;
  };
}

/**
 * Parse a prompt file into named sections.
 */
export function parsePrompt(filePath: string, options: ParserOptions): ParsedPrompt {
  const raw = fs.readFileSync(filePath, 'utf-8');
  const format = options.format === 'auto' ? detectFormat(raw) : options.format;

  switch (format) {
    case 'markdown':
      return parseMarkdown(raw);
    case 'xml':
      return parseXml(raw);
    case 'delimited':
      return parseDelimited(raw, options.delimiters!);
    default:
      return parseSingle(raw);
  }
}

/**
 * Parse prompt from a raw string (no file read).
 */
export function parsePromptString(raw: string, options: ParserOptions): ParsedPrompt {
  const format = options.format === 'auto' ? detectFormat(raw) : options.format;

  switch (format) {
    case 'markdown':
      return parseMarkdown(raw);
    case 'xml':
      return parseXml(raw);
    case 'delimited':
      return parseDelimited(raw, options.delimiters!);
    default:
      return parseSingle(raw);
  }
}

function detectFormat(raw: string): 'markdown' | 'xml' | 'single' {
  const lines = raw.split('\n');
  const markdownHeaders = lines.filter(l => /^## .+/.test(l));
  if (markdownHeaders.length >= 2) return 'markdown';

  const xmlTags = raw.match(/<section\s+name="[^"]+"\s*>/g);
  if (xmlTags && xmlTags.length >= 2) return 'xml';

  return 'single';
}

function parseMarkdown(raw: string): ParsedPrompt {
  const lines = raw.split('\n');
  const sections: PromptSection[] = [];
  let currentName: string | null = null;
  let currentLines: string[] = [];
  let currentMarker = '';

  for (const line of lines) {
    const match = line.match(/^## (.+)$/);
    if (match) {
      if (currentName !== null) {
        sections.push({
          name: slugify(currentName),
          content: currentLines.join('\n').trim(),
          startMarker: currentMarker,
        });
      }
      currentName = match[1];
      currentMarker = line;
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }

  if (currentName !== null) {
    sections.push({
      name: slugify(currentName),
      content: currentLines.join('\n').trim(),
      startMarker: currentMarker,
    });
  }

  if (sections.length === 0) {
    return parseSingle(raw);
  }

  // Capture any content before the first ## header as a preamble
  const firstHeaderIdx = lines.findIndex(l => /^## .+/.test(l));
  if (firstHeaderIdx > 0) {
    const preamble = lines.slice(0, firstHeaderIdx).join('\n').trim();
    if (preamble) {
      sections.unshift({ name: 'preamble', content: preamble });
    }
  }

  return { sections, raw, format: 'markdown' };
}

function parseXml(raw: string): ParsedPrompt {
  const sections: PromptSection[] = [];
  const re = /<section\s+name="([^"]+)"\s*>([\s\S]*?)<\/section>/g;
  let match;

  while ((match = re.exec(raw)) !== null) {
    sections.push({
      name: slugify(match[1]),
      content: match[2].trim(),
      startMarker: `<section name="${match[1]}">`,
      endMarker: '</section>',
    });
  }

  if (sections.length === 0) {
    return parseSingle(raw);
  }

  return { sections, raw, format: 'xml' };
}

function parseDelimited(raw: string, delimiters: { start: string; end: string | null }): ParsedPrompt {
  const lines = raw.split('\n');
  const sections: PromptSection[] = [];
  let currentName: string | null = null;
  let currentLines: string[] = [];
  let currentMarker = '';
  const startRe = new RegExp(`^${escapeRegex(delimiters.start)}(.+)$`);

  for (const line of lines) {
    const match = line.match(startRe);
    if (match) {
      if (currentName !== null) {
        sections.push({
          name: slugify(currentName),
          content: currentLines.join('\n').trim(),
          startMarker: currentMarker,
        });
      }
      currentName = match[1].trim();
      currentMarker = line;
      currentLines = [];
    } else if (delimiters.end && line.trim() === delimiters.end) {
      if (currentName !== null) {
        sections.push({
          name: slugify(currentName),
          content: currentLines.join('\n').trim(),
          startMarker: currentMarker,
          endMarker: delimiters.end,
        });
        currentName = null;
        currentLines = [];
      }
    } else {
      currentLines.push(line);
    }
  }

  if (currentName !== null) {
    sections.push({
      name: slugify(currentName),
      content: currentLines.join('\n').trim(),
      startMarker: currentMarker,
    });
  }

  if (sections.length === 0) {
    return parseSingle(raw);
  }

  return { sections, raw, format: 'delimited' };
}

function parseSingle(raw: string): ParsedPrompt {
  return {
    sections: [{ name: 'main', content: raw.trim() }],
    raw,
    format: 'single',
  };
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function getSectionNames(parsed: ParsedPrompt): string[] {
  return parsed.sections.map(s => s.name);
}

export function getSection(parsed: ParsedPrompt, name: string): PromptSection | undefined {
  return parsed.sections.find(s => s.name === name);
}

export function replaceSection(parsed: ParsedPrompt, name: string, newContent: string): ParsedPrompt {
  const sections = parsed.sections.map(s =>
    s.name === name ? { ...s, content: newContent } : s
  );
  return { ...parsed, sections };
}
