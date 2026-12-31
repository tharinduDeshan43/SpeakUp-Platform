import { afterAll, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { challenge, login } from "../api/accounts";
import { db, mac } from "../api/base";
import { service } from "../api/service";
import { workspace } from "./ceo-fixture";

afterAll(() => db.$disconnect());

it("checks email within the owner's company even across concurrent invites and revocation", async () => {
  async function register() {
    const company = workspace();
    await service("staff", "register", company);
    const { slug, email } = company;
    await challenge(slug, email);
    const code = (
      await readFile(".local/mail/" + mac(slug + ":" + email) + ".txt", "utf8")
    ).split("\n")[1];
    const session = await login(slug, email, code);
    return {
      email,
      manage: (data: object) => service("staff", "manage", data, session),
      me: () => service("staff", "me", {}, session),
    };
  }
  const first = await register(),
    second = await register();
  const invite = {
    action: "invite",
    role: "CEO",
    name: "Alex Vale",
    email: "alex@fictional.invalid",
  };
  const duplicate = { status: 409, field: "email" };
  await expect(
    first.manage({ ...invite, email: first.email.toUpperCase() }),
  ).rejects.toMatchObject(duplicate);
  const results = await Promise.allSettled([
    first.manage(invite),
    first.manage({ ...invite, email: "  ALEX@Fictional.invalid  " }),
  ]);
  expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  expect(results.find((x) => x.status === "rejected")).toMatchObject({
    reason: duplicate,
  });
  const profile = await first.me();
  expect(profile.members).toHaveLength(2);
  const member = profile.members.find(
    (m: { email: string }) => m.email === invite.email,
  );
  expect(member).toMatchObject({ role: "CEO", verified: false, active: true });
  await expect(
    first.manage({ ...invite, role: "Employee", emailInvite: true }),
  ).rejects.toMatchObject(duplicate);
  await first.manage({ action: "revoke", id: member.id });
  await expect(first.manage(invite)).rejects.toMatchObject(duplicate);
  expect(
    (await first.me()).members.find(
      (m: { email: string }) => m.email === invite.email,
    ),
  ).toMatchObject({ active: false, role: "CEO" });
  await expect(second.manage(invite)).resolves.toEqual({ invited: true });
});
