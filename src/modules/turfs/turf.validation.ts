import { z } from "zod";

export const SPORT_TYPES = ["Football", "Cricket", "Futsal", "Badminton", "Tennis"] as const;

export const turfIdParamSchema = z.object({
  id: z.string().min(1, "Turf ID is required"),
});

export const slotsQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format")
    .optional(),
});

export const listTurfsQuerySchema = z.object({
  search: z.string().trim().optional(),
  city: z.string().trim().optional(),
  sport: z.string().trim().optional(),
  minPrice: z.coerce.number().int().nonnegative().optional(),
  maxPrice: z.coerce.number().int().positive().optional(),
  sort: z.enum(["newest", "price_asc", "price_desc", "name"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

const baseTurfFields = {
  name: z.string().trim().min(3, "Turf name must be at least 3 characters").max(100),
  description: z.string().trim().min(10, "Description must be at least 10 characters").max(1500),
  city: z.string().trim().min(2, "City is required").max(60),
  address: z.string().trim().min(4, "Street address is required").max(200),
  sportType: z.enum(SPORT_TYPES),
  surface: z.string().trim().min(2, "Surface is required").max(60),
  pricePerHour: z.coerce.number().int().min(100, "Price must be at least ৳100").max(100000),
  openHour: z.coerce.number().int().min(0).max(23),
  closeHour: z.coerce.number().int().min(1).max(24),
  amenities: z.array(z.string().trim().min(1)).max(15).default([]),
  imageUrl: z.string().trim().url("Featured image must be a valid URL"),
  images: z.array(z.string().trim().url("Each gallery photo must be a valid URL")).max(6, "Maximum 6 images allowed").default([]),
  isActive: z.boolean().default(true),
};

export const createTurfSchema = z
  .object(baseTurfFields)
  .refine((d) => d.closeHour > d.openHour, {
    message: "Closing hour must be after opening hour",
    path: ["closeHour"],
  });

export const updateTurfSchema = z
  .object(baseTurfFields)
  .partial()
  .refine((d) => (d.openHour !== undefined && d.closeHour !== undefined ? d.closeHour > d.openHour : true), {
    message: "Closing hour must be after opening hour",
    path: ["closeHour"],
  });

export type ListTurfsQuery = z.infer<typeof listTurfsQuerySchema>;
export type CreateTurfInput = z.infer<typeof createTurfSchema>;
export type UpdateTurfInput = z.infer<typeof updateTurfSchema>;
