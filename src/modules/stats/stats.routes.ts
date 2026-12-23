import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { asyncHandler } from "../../utils/asyncHandler";
import { statsController } from "./stats.controller";

const router = Router();

router.get("/player", authenticate, authorize(Role.PLAYER, Role.OWNER, Role.ADMIN), asyncHandler(statsController.getPlayerStats));
router.get("/owner", authenticate, authorize(Role.OWNER, Role.ADMIN), asyncHandler(statsController.getOwnerStats));
router.get("/admin", authenticate, authorize(Role.ADMIN), asyncHandler(statsController.getAdminStats));

export const statsRoutes = router;
