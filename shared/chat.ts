export const reporterKinds = [
  "Reply",
  "Retaliation",
  "Meeting request",
  "Additional concern",
];
export const chatKinds = [
  ...reporterKinds,
  "Message",
  "Acknowledgement",
  "Feedback",
  "Check-in",
];
export type ChatMessage = {
  id: string;
  kind: string;
  created: string;
  text: string;
};
