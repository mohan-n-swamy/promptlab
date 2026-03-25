export interface TestMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface TestCase {
  id: string;
  messages: TestMessage[];
  context?: Record<string, unknown>;
  expected?: {
    response?: string;
    action?: string;
    tags?: string[];
  };
  metadata?: Record<string, unknown>;
  tags?: string[];
}

export interface Criterion {
  id: string;
  name: string;
  description: string;
  type: 'binary' | 'likert';
  weight: number;
  guardrail: boolean;
  rubric: string;
}

export interface CriteriaConfig {
  version: string;
  description: string;
  judge_instructions: string;
  criteria: Criterion[];
}

export interface CaseScore {
  case_id: string;
  scores: Record<string, 'YES' | 'NO' | 'N/A' | number>;
  failures: Array<{ criterion: string; evidence: string }>;
}

export interface CycleResult {
  cycle: number;
  section: string;
  mutationType: string;
  candidateScore: number;
  baselineScore: number;
  validationCandidateScore: number;
  validationBaselineScore: number;
  accepted: boolean;
  reason: string;
  perCase: CaseScore[];
  timestamp: string;
}

export interface OptimizationState {
  cycle: number;
  sectionIndex: number;
  mutationIndex: number;
  consecutiveRejects: number;
  bestScore: number;
  baselineScore: number;
  validationCaseIds: string[];
  totalCases: number;
  batchSize: number;
}

export interface ReplayResult {
  testCaseId: string;
  turns: Array<{
    userMessage: string;
    assistantResponse: string;
    action?: string;
  }>;
  finalAction?: string;
}
