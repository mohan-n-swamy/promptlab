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
  | 'sharpen_boundary'
  | 'add_cot'
  | 'xml_structure'
  | 'add_context_why'
  | 'positive_reframe'
  | 'explicit_routing'
  | 'data_grounding'
  | 'anti_pattern_fix'
  | 'self_critique'
  | 'escape_hatch'
  | 'task_decomposition'
  | 'response_prefix'
  | 'repeat_instruction'
  | 'role_persona'
  | 'risk_tiering'
  | 'output_structure_template'
  | 'generate_knowledge_first'
  | 'rephrase_before_respond'
  | 'system2_attention'
  | 'skeleton_then_detail'
  | 'step_back_abstraction';

export const MUTATION_TYPES: MutationType[] = [
  'reword',
  'reorder',
  'add_example',
  'remove_redundancy',
  'sharpen_boundary',
  'add_cot',
  'xml_structure',
  'add_context_why',
  'positive_reframe',
  'explicit_routing',
  'data_grounding',
  'anti_pattern_fix',
  'self_critique',
  'escape_hatch',
  'task_decomposition',
  'response_prefix',
  'repeat_instruction',
  'role_persona',
  'risk_tiering',
  'output_structure_template',
  'generate_knowledge_first',
  'rephrase_before_respond',
  'system2_attention',
  'skeleton_then_detail',
  'step_back_abstraction',
];
