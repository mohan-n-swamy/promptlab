export interface MutationRecord {
  attempts: number;
  accepts: number;
  totalImprovement: number;
}

export interface TrackerData {
  version: number;
  updatedAt: string;
  global: Record<string, MutationRecord>;
  bySection: Record<string, Record<string, MutationRecord>>;
}

export interface MutationRanking {
  mutation: string;
  weight: number;
  attempts: number;
  accepts: number;
  avgImprovement: number;
}
