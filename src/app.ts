import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env";
import { prisma } from "./config/prisma";
import { errorHandler } from "./middlewares/errorHandler";
import { authRoutes } from "./modules/auth/auth.routes";
import { turfRoutes } from "./modules/turfs/turf.routes";
import { asyncHandler } from "./utils/asyncHandler";
import { sendSuccess } from "./utils/apiResponse";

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
    return sendSuccess(res, { status: "ok", database: "connected" });
  }),
);

// Feature modules (Modular MVC)
app.use("/api/auth", authRoutes);
app.use("/api/turfs", turfRoutes);

// 404 fallback
app.use((_req, res) => {
  res.status(404).json({ success: false, message: "Route not found" });
});

app.use(errorHandler);
