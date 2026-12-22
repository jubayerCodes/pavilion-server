import { Router } from "express";
import rateLimit from "express-rate-limit";
import { authenticate } from "../../middlewares/authenticate";
import { validate } from "../../middlewares/validate";
import { authController } from "./auth.controller";
import { googleLoginSchema, loginSchema, registerSchema, updateProfileSchema } from "./auth.validation";

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many auth attempts. Please try again in a few minutes." },
});

export const authRoutes = Router();

authRoutes.post("/register", authLimiter, validate({ body: registerSchema }), authController.register);
authRoutes.post("/login", authLimiter, validate({ body: loginSchema }), authController.login);
authRoutes.post("/google", authLimiter, validate({ body: googleLoginSchema }), authController.googleLogin);
authRoutes.post("/refresh", authLimiter, authController.refresh);
authRoutes.post("/logout", authController.logout);
authRoutes.get("/me", authenticate, authController.me);
authRoutes.patch("/profile", authenticate, validate({ body: updateProfileSchema }), authController.updateProfile);
