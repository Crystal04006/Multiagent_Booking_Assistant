import { Router, type IRouter } from "express";
import { db, doctorsTable } from "@workspace/db";
import { ListDoctorsResponse } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/doctors", async (_req, res): Promise<void> => {
  const doctors = await db.select().from(doctorsTable).orderBy(doctorsTable.id);
  res.json(ListDoctorsResponse.parse(doctors));
});

export default router;
