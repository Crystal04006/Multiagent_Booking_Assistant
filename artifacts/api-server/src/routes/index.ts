import { Router, type IRouter } from "express";
import healthRouter from "./health";
import doctorsRouter from "./doctors";
import threadsRouter from "./threads";
import bookingsRouter from "./bookings";

const router: IRouter = Router();

router.use(healthRouter);
router.use(doctorsRouter);
router.use(threadsRouter);
router.use(bookingsRouter);

export default router;
