import { db, scope, defaults, roles } from "../api/base";
for (const [slug, name, country, size] of [
  ["abc-holdings", "ABC Holdings", "Germany", 120],
  ["ceylon-technologies", "Ceylon Technologies", "Sri Lanka", 250],
  ["gulf-services", "Gulf Services", "ADGM", 80],
  ["singapore-services", "Singapore Services", "Singapore", 300],
  ["platform", "Platform", "Local", 1],
] as const) {
  if (slug !== "platform" && !process.argv.includes("--fixtures")) continue;
  if (await db.directory.findUnique({ where: { slug } })) continue;
  const dir = await db.directory.create({ data: { slug, demo: true } });
  const tenant = dir.id;
  await scope(tenant, async (tx) => {
    if (slug !== "platform") {
      const config = {
        ...defaults,
        languages: [
          "en",
          "ar",
          "si",
          "ta",
          "de",
          "fr",
          "es",
          "nl",
          "it",
          "pt",
          "pl",
        ],
        privacy:
          "Synthetic test channel. Do not include personal information or real allegations.",
        policy:
          "Only use this channel to test fictional events. Cases are visible to designated handlers.",
        external:
          "Contact the relevant authority directly for external reporting.",
      };
      await tx.workspace.create({
        data: {
          tenant,
          name,
          country,
          size,
          profile: {},
          plan:
            size <= 100 ? "Starter" : size <= 250 ? "Professional" : "Business",
          trialEnds: new Date(Date.now() + 14 * 86400000),
          draft: config,
          published: config,
          version: 1,
          tested: true,
          step: 13,
        },
      });
      await tx.revision.create({ data: { tenant, version: 1, config } });
    }
    for (const role of slug === "platform"
      ? ["Platform"]
      : ["Owner", ...roles, "Intake2", "Independent2"]) {
      await tx.member.create({
        data: {
          tenant,
          name: "Test " + role,
          role: role.replace("2", ""),
          email: role.toLowerCase() + "@" + slug + ".invalid",
          identity: role === "Intake",
          verified: true,
          expiry: role === "External" ? new Date(Date.now() + 86400000) : null,
        },
      });
    }
  });
  console.log("Seeded", slug);
}
await db.$disconnect();
