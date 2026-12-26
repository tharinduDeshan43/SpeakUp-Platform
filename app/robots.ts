import { headers } from "next/headers";
export default async function robots() {
  const market = (await headers()).get("x-surface") === "market";
  return {
    rules: { userAgent: "*", disallow: market ? "/api/" : "/" },
    sitemap: market ? process.env.MARKET_ORIGIN + "/sitemap.xml" : undefined,
  };
}
