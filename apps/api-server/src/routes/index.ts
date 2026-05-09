import { Router, type IRouter } from "express";
import healthRouter from "./health";
import usersRouter from "./users";
import tripsRouter from "./trips";
import participantsRouter from "./participants";
import itineraryRouter from "./itinerary";
import eventsRouter from "./events";
import assetsRouter from "./assets";
import opportunitiesRouter from "./opportunities";
import notesRouter from "./notes";
import groupsRouter from "./groups";
import locationsRouter from "./locations";
import stagingRouter from "./staging";
import dashboardRouter from "./dashboard";
import aiRouter from "./ai";

const router: IRouter = Router();

router.use(healthRouter);
router.use(usersRouter);
router.use(tripsRouter);
router.use(participantsRouter);
router.use(itineraryRouter);
router.use(eventsRouter);
router.use(assetsRouter);
router.use(opportunitiesRouter);
router.use(notesRouter);
router.use(groupsRouter);
router.use(locationsRouter);
router.use(stagingRouter);
router.use(dashboardRouter);
router.use(aiRouter);

export default router;
