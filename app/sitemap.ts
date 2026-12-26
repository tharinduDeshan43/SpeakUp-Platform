import { pages } from "./copy";
import { headers } from "next/headers";
export default async function sitemap() {
  return (await headers()).get("x-surface") === "market"
    ? ["", ...Object.keys(pages)].map((x) => ({
        url: process.env.MARKET_ORIGIN + "/" + x,
      }))
    : [];
}
