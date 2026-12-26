import { it, expect } from "vitest";
import { simulateEU, draftProfiles } from "../api/compliance";
it("keeps reviewed clocks inactive and simulates the EU no-ack and actual-ack anchors", () => {
  const received = new Date("2023-11-24T12:00Z");
  expect(draftProfiles.every((p) => p.review === "Draft")).toBe(true);
  expect(simulateEU(received, "Europe/Berlin").feedback.toISOString()).toBe(
    "2024-03-01T12:00:00.000Z",
  );
  expect(
    simulateEU(
      received,
      "Europe/Berlin",
      new Date("2023-11-30T12:00Z"),
    ).feedback.toISOString(),
  ).toBe("2024-02-29T12:00:00.000Z");
  expect(() => simulateEU(received, "invalid")).toThrow();
});
