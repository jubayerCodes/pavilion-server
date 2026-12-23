import { Router } from "express";
import { Role } from "@prisma/client";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validate } from "../../middlewares/validate";
import { turfController } from "./turf.controller";
import {
  createTurfSchema,
  listTurfsQuerySchema,
  slotsQuerySchema,
  turfIdParamSchema,
  updateTurfSchema,
} from "./turf.validation";

export const turfRoutes = Router();

// Public discovery & canonical filter options
turfRoutes.get("/", validate({ query: listTurfsQuerySchema }), turfController.listPublic);
turfRoutes.get("/meta", turfController.getMeta);

// Protected collection routes (declared before /:id so Express never treats them as an ID)
turfRoutes.get("/mine", authenticate, authorize(Role.OWNER, Role.ADMIN), turfController.listMine);
turfRoutes.get(
  "/admin/all",
  authenticate,
  authorize(Role.ADMIN),
  validate({ query: listTurfsQuerySchema }),
  turfController.listAllAdmin,
);

// Public single turf + live slot availability
turfRoutes.get("/:id", validate({ params: turfIdParamSchema }), turfController.getById);
turfRoutes.get(
  "/:id/slots",
  validate({ params: turfIdParamSchema, query: slotsQuerySchema }),
  turfController.getSlots,
);

// Protected mutations (ownership enforced in turfService)
turfRoutes.post(
  "/",
  authenticate,
  authorize(Role.OWNER, Role.ADMIN),
  validate({ body: createTurfSchema }),
  turfController.create,
);
turfRoutes.patch(
  "/:id",
  authenticate,
  authorize(Role.OWNER, Role.ADMIN),
  validate({ params: turfIdParamSchema, body: updateTurfSchema }),
  turfController.update,
);
turfRoutes.delete(
  "/:id",
  authenticate,
  authorize(Role.OWNER, Role.ADMIN),
  validate({ params: turfIdParamSchema }),
  turfController.remove,
);
