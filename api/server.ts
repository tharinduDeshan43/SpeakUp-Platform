import "reflect-metadata";
import { Module, Controller, Post, Param, Req, Res } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ExpressAdapter } from "@nestjs/platform-express";
import express, { type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import next from "next";
import { createServer } from "node:http";
import { realpathSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { ZodError } from "zod";
import { Problem, db, origins, Surface, limit, scope, serialize } from "./base";
import {
  prepareScanner,
  prepareStorage,
  scanPending,
  enabled,
} from "./evidence";
import { pushNotices } from "./outbox";
import { reminders } from "./cases";
import { service } from "./service";
import { verifiedPoll } from "./chat";
import { subscriptionsEnabled } from "../shared/features";
import { stripeSandbox } from "./stripe";
import { verifiedPayment } from "./billing";
const dev = process.argv.includes("--dev");
const privateSockets = process.env.PRIVATE_TEST_SOCKETS === "true";
if (privateSockets) {
  const dir = statSync(".local");
  if (
    process.platform !== "linux" ||
    !dir.isDirectory() ||
    dir.uid !== process.getuid?.() ||
    dir.mode & 0o077 ||
    process.env.COMPOSE_LOCAL === "true" ||
    dev
  )
    throw Error(
      "Private test sockets require an owner-only Linux runtime directory.",
    );
  process.umask(0o077);
}
const apiOnly = process.argv.includes("--api");
const web = apiOnly
  ? null
  : next({ dev, webpack: true, hostname: "localhost", port: 43100 });
if (web) await web.prepare();
@Controller("api")
class Api {
  @Post(":op")
  async post(
    @Req() req: Request,
    @Res() res: Response,
    @Param("op") op: string,
  ) {
    const surface = res.locals.surface as Surface;
    try {
      if (
        req.headers.origin !== origins[surface] ||
        req.headers["x-speak"] !== "1" ||
        !req.is("application/json")
      )
        throw new Problem("Request refused.", 403);
      if (!req.body || typeof req.body !== "object" || Array.isArray(req.body))
        throw new Problem("Invalid request.");
      const key = "speak_" + surface;
      const poll =
        op === "chat" &&
        verifiedPoll(surface, req.body, req.cookies[key] || "");
      // Rotating, one-way bucket only. No source address is persisted.
      await limit(
        "request:" +
          Math.floor(Date.now() / 600000) +
          (poll ? req.body.tag : req.socket.remoteAddress) +
          op,
        op === "login" || op === "challenge" ? 90 : 600,
      );
      const result = await service(
        surface,
        op,
        req.body,
        req.cookies[key] || "",
        (v) =>
          res.cookie(key, v, {
            httpOnly: true,
            sameSite: "strict",
            path: "/api",
            secure: false,
            maxAge: v ? 28800000 : 0,
          }),
      );
      res.status(200).json(result);
    } catch (e: any) {
      if (e instanceof Problem)
        return res.status(e.status).json({ error: e.message, field: e.field });
      if (e instanceof ZodError)
        return res.status(400).json({
          error:
            "Check " +
            (e.issues[0]?.path.join(" ") || "the form fields") +
            " and try again.",
        });
      if (e.code === "P2002")
        return res
          .status(409)
          .json({ error: "That address or record is already in use." });
      if (e.code === "P2025")
        return res.status(404).json({ error: "Record unavailable." });
      console.error(
        "Request failed",
        op.match(/^[a-z-]{1,20}$/) ? op : "other",
        /^P\d+$/.test(e.code) ? e.code : "internal",
      );
      res
        .status(500)
        .json({ error: "Unable to complete the request. Retry shortly." });
    }
  }
}
@Module({ controllers: [Api] })
class Root {}
const app = express();
app.disable("x-powered-by");
app.use(
  helmet({
    contentSecurityPolicy: false,
    strictTransportSecurity: false,
    referrerPolicy: { policy: "no-referrer" },
    crossOriginResourcePolicy: { policy: "same-origin" },
  }),
);
app.use((req, res, next) => {
  const entry = Object.entries(origins).find(
    ([, o]) => new URL(o).host === req.headers.host,
  );
  // The private listener checks the exact host against its own socket
  // before Express. TCP listeners must also match the actual local port.
  if (
    !entry ||
    (!privateSockets && Number(new URL(entry[1]).port) !== req.socket.localPort)
  ) {
    res.status(404).send("Site unavailable");
    return;
  }
  res.locals.surface = entry[0];
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader(
    "Permissions-Policy",
    "geolocation=(), microphone=(), camera=()",
  );
  const nonce = randomBytes(18).toString("base64");
  const policy =
    "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'nonce-" +
    nonce +
    "'" +
    (dev ? " 'unsafe-eval'" : "");
  req.headers["content-security-policy"] = policy;
  req.headers["x-surface"] = entry[0];
  res.setHeader("Content-Security-Policy", policy);
  if (req.path.startsWith("/api/")) return next();
  if (!web || !["GET", "HEAD"].includes(req.method)) {
    res.sendStatus(404);
    return;
  }
  return web.getRequestHandler()(req, res);
});
if (subscriptionsEnabled && process.env.STRIPE_TEST_WEBHOOK_SECRET) {
  const adapter = stripeSandbox(process.env.STRIPE_TEST_WEBHOOK_SECRET);
  app.post(
    "/api/hooks/stripe-test",
    express.raw({ type: "application/json", limit: "128kb", inflate: false }),
    async (req, res) => {
      if (res.locals.surface !== "platform" || !Buffer.isBuffer(req.body))
        return res.sendStatus(404);
      try {
        const result = await verifiedPayment(
          adapter,
          req.body,
          req.get("stripe-signature") || "",
        );
        res.json({ status: result.status });
      } catch (e) {
        res
          .status(
            e instanceof Problem ? e.status : e instanceof ZodError ? 400 : 503,
          )
          .json({ error: "Payment event not processed." });
      }
    },
  );
}
app.use(cookieParser());
app.use(express.json({ limit: "7mb" }));
app.use(
  (err: unknown, req: Request, res: Response, next: express.NextFunction) => {
    res.status(400).json({ error: "Invalid or oversized request." });
  },
);
await prepareStorage();
await prepareScanner();
const nest = await NestFactory.create(Root, new ExpressAdapter(app), {
  bodyParser: false,
  logger: false,
});
await nest.init();
const servers = Object.entries(origins).map(([surface, o]) => {
  if (privateSockets) {
    const server = createServer((req, res) => {
      // Bind the surface to the listening socket. A client cannot switch
      // surfaces by forging a Host or forwarding header.
      if (req.headers.host !== new URL(o).host) {
        res.writeHead(404);
        res.end();
        return;
      }
      app(req, res);
    });
    return server.listen(
      resolve(realpathSync(".local"), surface + ".sock"),
      () => console.log("Private socket", surface),
    );
  }
  return createServer(app).listen(
    Number(new URL(o).port),
    process.env.COMPOSE_LOCAL === "true" ? "0.0.0.0" : new URL(o).hostname,
    () => console.log("Local", o),
  );
});
let working = false;
async function tick() {
  if (working) return;
  working = true;
  try {
    await db.limit.deleteMany({ where: { until: { lt: new Date() } } });
    for (const { id } of await db.directory.findMany()) {
      try {
        await scope(id, async (tx) => {
          await serialize(tx, id);
          await reminders(tx, id);
        });
      } catch {
        console.error("Workspace reminder sweep failed");
      }
      await pushNotices(id).catch(() => console.error("Delivery postponed"));
    }
  } catch {
    console.error("Reminder sweep failed. Retrying next minute.");
  } finally {
    working = false;
  }
}
const timer = setInterval(tick, 60000);
// Scanner stalls must not delay reminders, notifications or report intake.
let scanBusy = false;
async function drainFiles() {
  if (scanBusy) return;
  scanBusy = true;
  try {
    if (!enabled) await prepareScanner();
    if (!enabled) return;
    for (const { id } of await db.directory.findMany({
      select: { id: true },
    })) {
      await scanPending(id).catch(() =>
        console.error("Attachment check postponed."),
      );
    }
  } catch {
    console.error("Attachment queue unavailable.");
  } finally {
    scanBusy = false;
  }
}
const scanTimer = setInterval(drainFiles, 60000);
void drainFiles();
process.on("SIGTERM", async () => {
  clearInterval(timer);
  clearInterval(scanTimer);
  for (const server of servers) server.close();
  await nest.close();
  await db.$disconnect();
  process.exit(0);
});
