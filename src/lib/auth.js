export function requireAdmin(req, res, next) {
  const header = req.headers["authorization"] ?? "";
  const [scheme, token] = header.split(" ");

  const expected = process.env.ADMIN_TOKEN;
  if (!expected) {
    // Fail closed: if the operator hasn't set a token, nobody gets in.
    return res.status(503).json({ error: "Admin endpoint not configured" });
  }

  if (scheme !== "Bearer" || token !== expected) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  next();
}
