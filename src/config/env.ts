import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  CLIENT_URL: z
    .string()
    .url()
    .default("http://localhost:3000")
    .transform((u) => u.replace(/\/+$/, "")),
  SERVER_URL: z
    .string()
    .url()
    .default("http://localhost:5000")
    .transform((u) => u.replace(/\/+$/, "")),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters").default("dev-only-change-me-in-production"),
  JWT_REFRESH_SECRET: z.string().min(16).optional(),
  JWT_ACCESS_EXPIRES_IN: z
    .string()
    .regex(/^\d+[smhd]$/i, "Use a duration like 15m, 1h, 7d, or 30d")
    .default("15m"),
  JWT_REFRESH_EXPIRES_IN: z
    .string()
    .regex(/^\d+[smhd]$/i, "Use a duration like 15m, 1h, 7d, or 30d")
    .default("30d"),
  FIREBASE_PROJECT_ID: z.string().optional(),
  FIREBASE_CLIENT_EMAIL: z.string().optional(),
  FIREBASE_PRIVATE_KEY: z.string().optional(),
  SSL_STORE_ID: z.string().optional(),
  SSL_STORE_PASS: z.string().optional(),
  SSL_PAYMENT_API: z.string().url().optional(),
  SSL_VALIDATION_API: z.string().url().optional(),
  SSL_IPN_URL: z.string().url().optional(),
  SSL_REFUND_API: z.string().url().optional(),
  SSL_SUCCESS_PATH: z.string().regex(/^\//, "Must start with /").default("/api/payments/success"),
  SSL_FAIL_PATH: z.string().regex(/^\//, "Must start with /").default("/api/payments/fail"),
  SSL_CANCEL_PATH: z.string().regex(/^\//, "Must start with /").default("/api/payments/cancel"),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment variables:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
