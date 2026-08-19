import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import helmet from "helmet";
import { shareRoutes } from "./routes/share.js";
import { adminRoutes } from "./routes/admin.js";
import { checkRateLimit } from "./lib/rateLimit.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
export { app };
export default app;

app.use(helmet());
app.use(express.json());

app.use("/share", async (req, res, next) => {
  if (req.method !== "POST") return next();

  const ip =
    req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ??
    req.socket.remoteAddress ??
    "unknown";
  const allowed = await checkRateLimit(ip);
  if (!allowed) {
    return res
      .status(429)
      .json({ error: "Too many requests, try again shortly" });
  }
  next();
});

app.get("/health", (req, res) => res.json({ ok: true }));
app.use("/", shareRoutes);
app.use("/", adminRoutes);

// Static files: on Vercel this is redundant (public/ is served directly by
// the platform, before requests ever reach this function) but it's what
// makes `pnpm dev` work locally without needing the Vercel CLI.
app.use(express.static(path.join(__dirname, "..", "public")));
