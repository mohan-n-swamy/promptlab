export interface PromptSection {
  name: string;
  content: string;
  startMarker?: string;
  endMarker?: string;
}

export interface ParsedPrompt {
  sections: PromptSection[];
  raw: string;
  format: 'markdown' | 'xml' | 'delimited' | 'single';
}

export type MutationType =
  | 'reword'
  | 'reorder'
  | 'add_example'
  | 'remove_redundancy'
  | 'sharpen_boundary';

export const MUTATION_TYPES: MutationType[] = [
  'reword',
  'reorder',
  'add_example',
  'remove_redundancy',
  'sharpen_boundary',
];
