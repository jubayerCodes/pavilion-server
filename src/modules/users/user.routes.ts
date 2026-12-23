import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validate } from "../../middlewares/validate";
import { asyncHandler } from "../../utils/asyncHandler";
import { userController } from "./user.controller";
import {
  listUsersQuerySchema,
  updateUserBlockBodySchema,
  updateUserRoleBodySchema,
  userIdParamSchema,
} from "./user.validation";

const router = Router();

router.use(authenticate, authorize(Role.ADMIN));

router.get("/", validate({ query: listUsersQuerySchema }), asyncHandler(userController.listUsers));
router.patch(
  "/:id/role",
  validate({ params: userIdParamSchema, body: updateUserRoleBodySchema }),
  asyncHandler(userController.updateUserRole),
);
router.patch(
  "/:id/block",
  validate({ params: userIdParamSchema, body: updateUserBlockBodySchema }),
  asyncHandler(userController.updateUserBlock),
);

export const userRoutes = router;
