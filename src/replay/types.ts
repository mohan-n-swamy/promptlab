export interface ReplayTurn {
  userMessage: string;
  assistantResponse: string;
  action?: string;
}

export interface ReplayResult {
  testCaseId: string;
  turns: ReplayTurn[];
  finalAction?: string;
}
