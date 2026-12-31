export const minimumReports = 5;

export type ReportSummary = {
  // A withheld count is different from a measured zero.
  total: number | null;
  open: number | null;
  resolved: number | null;
  statuses: { stage: string; count: number; resolved: boolean }[];
  combined: boolean;
};
