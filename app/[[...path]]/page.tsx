import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { Market } from "../market";
import { pages } from "../copy";
import { Portal } from "../portal";
import { Staff } from "../staff";
import type { Metadata } from "next";
type Args = { params: Promise<{ path?: string[] }> };
export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const route = (await params).path?.[0] || "";
  const market = (await headers()).get("x-surface") === "market";
  return {
    title:
      ((market && Object.hasOwn(pages, route) && pages[route]?.[0]) ||
        "Confidential reporting") + " | InTalent SpeakUp",
    description:
      "Receive concerns, manage investigations and follow up through a private mailbox with InTalent SpeakUp.",
    robots: { index: market, follow: market },
  };
}
export default async function Page({ params }: Args) {
  const path = (await params).path || [];
  const surface = (await headers()).get("x-surface");
  const origins = {
    staff: process.env.STAFF_ORIGIN!,
    market: process.env.MARKET_ORIGIN!,
    portal: process.env.PORTAL_ORIGIN!,
    platform: process.env.PLATFORM_ORIGIN!,
  };
  if (
    surface === "market" &&
    path.length &&
    !Object.hasOwn(pages, path.join("/"))
  )
    notFound();
  if (surface === "staff" && path.length && path.join("/") !== "register")
    notFound();
  if (surface === "platform" && path.length) notFound();
  if (surface === "market")
    return <Market path={path.join("/")} origins={origins} />;
  if (surface === "portal") return <Portal path={path} />;
  return (
    <Staff platform={surface === "platform"} path={path} origins={origins} />
  );
}
