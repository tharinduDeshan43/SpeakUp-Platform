export const inputKinds = ["Text", "Date", "Dropdown", "Checkbox"] as const;
export type Question = {
  label: string;
  kind: (typeof inputKinds)[number];
  options: string[];
  category: string;
  required: boolean;
};
export function selectedAnswers(values: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(values)
      .filter(([k, v]) => /^q\d+$/.test(k) && v.trim())
      .map(([k, v]) => [k, v.trim()]),
  );
}
