import { it, expect, afterAll } from "vitest";
import { readFile } from "node:fs/promises";
import { service } from "../api/service";
import { db, mac } from "../api/base";
import { challenge, login } from "../api/accounts";
import { chatTag } from "../api/chat";
import { workspace, addReports } from "./ceo-fixture";

afterAll(() => db.$disconnect());

it("gives a CEO only protected company totals and denies case and management access", async () => {
  const org = workspace(),
    another = workspace();
  const { slug } = org;
  for (const data of [org, another]) await service("staff", "register", data);
  const sign = async (email: string) => {
    await challenge(slug, email);
    const code = (
      await readFile(".local/mail/" + mac(slug + ":" + email) + ".txt", "utf8")
    ).split("\n")[1];
    return login(slug, email, code);
  };
  const owner = await sign(org.email);
  const manage = (b: object) => service("staff", "manage", b, owner);
  const invite = {
    action: "invite",
    name: "Test CEO",
    role: "CEO",
    email: "ceo@" + slug + ".invalid",
  };
  await expect(manage({ ...invite, identity: true })).rejects.toMatchObject({
    status: 403,
  });
  await manage(invite);
  const session = await sign(invite.email);
  const me = () =>
    service(
      "staff",
      "me",
      { slug: another.slug, form: "west", role: "Owner" },
      session,
    );
  await manage({ action: "create-form", slug: "west", name: "West" });
  await addReports(another.slug, { Closed: 10 });
  await addReports(slug, { Received: 10 }, "", true);
  expect(await me()).toEqual({
    role: "CEO",
    name: invite.name,
    company: org.name,
    site: slug,
    summary: { total: 0, open: 0, resolved: 0, statuses: [], combined: false },
  });
  const ref = await addReports(slug, { Received: 4 });
  expect((await me()).summary).toEqual({
    total: null,
    open: null,
    resolved: null,
    statuses: [],
    combined: false,
  });
  await addReports(slug, { Received: 1 });
  expect((await me()).summary).toMatchObject({
    total: 5,
    open: 5,
    resolved: 0,
  });
  await addReports(slug, { Closed: 1 }, "west");
  expect((await me()).summary).toEqual({
    total: 6,
    open: null,
    resolved: null,
    statuses: [],
    combined: false,
  });
  await addReports(slug, { Resolved: 5, Reopened: 2 }, "west");
  expect((await me()).summary).toEqual({
    total: 13,
    open: 7,
    resolved: 6,
    combined: true,
    statuses: [
      { stage: "Open stages", count: 7, resolved: false },
      { stage: "Resolved or closed", count: 6, resolved: true },
    ],
  });
  await addReports(slug, { Reopened: 3, Closed: 4 });
  expect(await me()).toEqual({
    role: "CEO",
    name: invite.name,
    company: org.name,
    site: slug,
    summary: {
      total: 20,
      open: 10,
      resolved: 10,
      combined: false,
      statuses: [
        { stage: "Received", count: 5, resolved: false },
        { stage: "Reopened", count: 5, resolved: false },
        { stage: "Resolved", count: 5, resolved: true },
        { stage: "Closed", count: 5, resolved: true },
      ],
    },
  });
  await addReports(slug, { Triage: 2, Assigned: 3 });
  const grouped = (await me()).summary;
  expect(grouped.statuses).toContainEqual({
    stage: "Other open stages",
    count: 5,
    resolved: false,
  });
  expect(grouped.statuses.map((row: { count: number }) => row.count)).toEqual([
    5, 5, 5, 5, 5,
  ]);
  const profile = await service("staff", "me", { role: "CEO" }, owner);
  expect(profile).not.toHaveProperty("summary");
  const member = profile.members.find(
    (m: { role: string }) => m.role === "CEO",
  );
  for (const op of [
    "case",
    "chat",
    "register-export",
    "recovery",
    "readiness",
    "manage",
    "test",
    "qr",
    "campaigns",
    "ethics",
  ]) {
    await expect(
      service(
        "staff",
        op,
        { ref, action: "detail", tag: chatTag("staff", { ref }, session) },
        session,
      ),
    ).rejects.toMatchObject({ status: 403 });
  }
  await expect(service("platform", "me", {}, session)).rejects.toMatchObject({
    status: 401,
  });
  await manage({ action: "revoke", id: member.id });
  await expect(me()).rejects.toMatchObject({ status: 401 });
});
