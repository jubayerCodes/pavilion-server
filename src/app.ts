import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env";
import { prisma } from "./config/prisma";
import { errorHandler } from "./middlewares/errorHandler";
import { authRoutes } from "./modules/auth/auth.routes";
import { bookingRoutes } from "./modules/bookings/booking.routes";
import { paymentController } from "./modules/payments/payment.controller";
import { paymentRoutes } from "./modules/payments/payment.routes";
import { statsRoutes } from "./modules/stats/stats.routes";
import { turfRoutes } from "./modules/turfs/turf.routes";
import { userRoutes } from "./modules/users/user.routes";
import { asyncHandler } from "./utils/asyncHandler";
import { sendError, sendSuccess } from "./utils/apiResponse";

export const app = express();

// Trust proxy so rate limiting and secure cookies work behind Render / reverse proxies
app.set("trust proxy", 1);

app.use(helmet());
app.use(
  cors({
    origin: env.CLIENT_URL,
    credentials: true,
  }),
);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Health check verifying Express + PostgreSQL connectivity
app.get(
  "/api/health",
  asyncHandler(async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    return sendSuccess(res, {
      statusCode: 200,
      message: "Pavilion API is healthy",
      data: { status: "ok", database: "connected" },
    });
  }),
);

// Feature modules (Modular MVC)
app.use("/api/auth", authRoutes);
app.use("/api/turfs", turfRoutes);
app.use("/api/bookings", bookingRoutes);
// Public SSLCommerz redirect callbacks mounted from env paths so URLs and routes stay in sync
app.post(env.SSL_SUCCESS_PATH, paymentController.handleSuccess);
app.post(env.SSL_FAIL_PATH, paymentController.handleFail);
app.post(env.SSL_CANCEL_PATH, paymentController.handleCancel);

app.use("/api/payments", paymentRoutes);
app.use("/api/users", userRoutes);
app.use("/api/stats", statsRoutes);

// 404 fallback
app.use((_req, res) => {
  return sendError(res, { statusCode: 404, message: "Route not found" });
});

app.use(errorHandler);
