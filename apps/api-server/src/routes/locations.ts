import { Router, type IRouter } from "express";
import { db, locationsTable } from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";
import { CreateLocationBody } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/locations", requireAuth, async (_req, res): Promise<void> => {
  const locations = await db.select().from(locationsTable);
  res.json(locations);
});

router.post("/locations", requireAuth, async (req, res): Promise<void> => {
  const parsed = CreateLocationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [location] = await db.insert(locationsTable).values(parsed.data).returning();
  res.status(201).json(location);
});

export default router;
