import { randomUUID } from "node:crypto";
import { db, scope, seal, token } from "../api/base";

export const workspace = () => {
  const slug = "summary-" + randomUUID();
  return {
    slug,
    name: "Westbridge Logistics",
    admin: "Test Owner",
    email: "owner@" + slug + ".invalid",
    country: "Sri Lanka",
    industry: "Logistics",
    language: "en",
    currency: "USD",
    size: 60,
    address: "Test",
    phone: "000",
    trading: "",
    registration: "",
    website: "",
  };
};

// Only fabricate status distributions inside a newly registered local test company.
export async function addReports(
  slug: string,
  groups: Record<string, number>,
  form = "",
  test = false,
) {
  if (
    !/^summary-[a-f0-9-]{36}$/.test(slug) ||
    process.env.MAIL_SINK !== "file" ||
    process.env.PRIVATE_TEST_SOCKETS === "true"
  )
    throw Error("Local fixtures only.");
  const { id: tenant } = await db.directory.findUniqueOrThrow({
    where: { slug },
  });
  const due = new Date(Date.now() + 864000000);
  const data = Object.entries(groups).flatMap(([stage, count]) =>
    Array.from({ length: count }, () => {
      const ref = "SU-" + randomUUID().slice(-12).toUpperCase();
      return {
        tenant,
        ref,
        form,
        stage,
        test,
        category: "Theft",
        mode: "Anonymous",
        digest: token(),
        content: seal(
          tenant + ref,
          JSON.stringify({ description: "Private fixture" }),
        ),
        revision: test ? 0 : 1,
        ackDue: due,
        feedbackDue: due,
      };
    }),
  );
  await scope(tenant, (tx) => tx.incident.createMany({ data }));
  return data[0].ref;
}
