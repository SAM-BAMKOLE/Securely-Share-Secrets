import { Router } from "express";
import { requireAdmin } from "../lib/auth.js";
import { deleteSecret } from "../lib/redis.js";

export const adminRoutes = Router();

adminRoutes.delete("/admin/share/:id", requireAdmin, async (req, res) => {
  const deleted = await deleteSecret(req.params.id);

  if (!deleted) {
    return res.status(404).json({ error: "Not found" });
  }

  res.status(204).end();
});
