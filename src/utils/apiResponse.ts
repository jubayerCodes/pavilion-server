import type { Response } from "express";

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface FieldError {
  field: string;
  message: string;
}

interface SuccessPayload<T> {
  statusCode?: number;
  message: string;
  data: T;
  meta?: PaginationMeta;
}

interface ErrorPayload {
  statusCode: number;
  message: string;
  errors?: FieldError[];
}

/** Standardized success envelope: { success: true, statusCode, message, data, meta? }. */
export const sendSuccess = <T>(res: Response, { statusCode = 200, message, data, meta }: SuccessPayload<T>) =>
  res.status(statusCode).json({
    success: true,
    statusCode,
    message,
    data,
    ...(meta ? { meta } : {}),
  });

/** Standardized error envelope: { success: false, statusCode, message, errors? }. */
export const sendError = (res: Response, { statusCode, message, errors }: ErrorPayload) =>
  res.status(statusCode).json({
    success: false,
    statusCode,
    message,
    ...(errors ? { errors } : {}),
  });
