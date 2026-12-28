import { check, slug, Tx } from "./base";
import type { Workspace, Prisma } from "@prisma/client";

export const formKey = (value: unknown) =>
  value === undefined || value === "" ? "" : slug.parse(value);

// The main form keeps its original address. Secondary forms share only the
// company profile and team. Lookups must always include the session tenant.
export async function formState(tx: Tx, workspace: Workspace, form: string) {
  if (!form) return workspace;
  const row = await tx.reportingForm.findUnique({
    where: { tenant_slug: { tenant: workspace.tenant, slug: form } },
  });
  check(row, "Reporting form unavailable.", 404);
  const { step, draft, published, version, tested } = row;
  return {
    ...workspace,
    step,
    draft,
    published,
    version,
    tested,
    formName: row.name,
  };
}
type Changes = Partial<Pick<Workspace, "step" | "tested" | "version">> & {
  draft?: Prisma.InputJsonValue;
  published?: Prisma.InputJsonValue;
};
export async function updateForm(
  tx: Tx,
  tenant: string,
  form: string,
  data: Changes,
) {
  if (form) {
    await tx.reportingForm.update({
      where: { tenant_slug: { tenant, slug: form } },
      data,
    });
  } else {
    await tx.workspace.update({ where: { tenant }, data });
  }
}
