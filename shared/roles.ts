export const recipientRoles = ["Intake", "Independent"] as const;
export const otherRoles = [
  "CEO",
  "Investigator",
  "External",
  "Survey",
  "Finance",
  "Employee",
  "Compliance",
  "Partner",
] as const;
export const roles = [...recipientRoles, ...otherRoles] as const;
export type RecipientRole = (typeof recipientRoles)[number];
export type OtherRole = (typeof otherRoles)[number];
export type TeamRole = (typeof roles)[number];
