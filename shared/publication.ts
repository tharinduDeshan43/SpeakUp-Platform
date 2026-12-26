type Recipient = {
  role: string;
  active: boolean;
  verified: boolean;
  reserve?: boolean;
  expiry: string | Date | null;
};

const notices = {
  privacy: "Privacy notice",
  policy: "Whistleblowing policy",
  external: "External reporting information",
};

// The owner checklist and the server-side publication gate use the same rules.
export function publicationChecks(
  members: Recipient[],
  draft: unknown,
  tested: boolean,
) {
  const now = Date.now();
  const eligible = members.filter(
    (m) =>
      m.active &&
      !m.reserve &&
      (!m.expiry || new Date(m.expiry).getTime() > now),
  );
  const route = (role: string) => {
    const recipients = eligible.filter((m) => m.role === role);
    if (recipients.some((m) => m.verified)) return "Verified";
    return recipients.length ? "Pending" : "Missing";
  };
  const intake = route("Intake");
  const independent = route("Independent");
  const missingNotices = Object.entries(notices)
    .filter(([key]) => {
      const value = (draft as Record<string, unknown> | null)?.[key];
      return typeof value !== "string" || !value.trim();
    })
    .map(([, label]) => label);
  const routesReady = intake === "Verified" && independent === "Verified";
  return {
    intake,
    independent,
    missingNotices,
    routesReady,
    ready: routesReady && missingNotices.length === 0 && tested,
  };
}
