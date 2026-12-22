import type { Request, Response } from "express";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/apiResponse";
import {
  clearAuthCookies,
  REFRESH_COOKIE_NAME,
  setAuthCookies,
  setTokenCookie,
} from "../../utils/jwt";
import { authService } from "./auth.service";

const register = asyncHandler(async (req: Request, res: Response) => {
  const { user, accessToken, refreshToken } = await authService.register(req.body);
  setAuthCookies(res, accessToken, refreshToken);
  return sendSuccess(res, { user }, 201);
});

const login = asyncHandler(async (req: Request, res: Response) => {
  const { user, accessToken, refreshToken } = await authService.login(req.body);
  setAuthCookies(res, accessToken, refreshToken);
  return sendSuccess(res, { user });
});

const googleLogin = asyncHandler(async (req: Request, res: Response) => {
  const { user, accessToken, refreshToken } = await authService.googleLogin(req.body);
  setAuthCookies(res, accessToken, refreshToken);
  return sendSuccess(res, { user });
});

const refresh = asyncHandler(async (req: Request, res: Response) => {
  const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
  const { user, accessToken } = await authService.refresh(refreshToken);
  setTokenCookie(res, "access", accessToken);
  return sendSuccess(res, { user });
});

const logout = asyncHandler(async (_req: Request, res: Response) => {
  clearAuthCookies(res);
  return sendSuccess(res, { message: "Logged out successfully." });
});

const me = asyncHandler(async (req: Request, res: Response) => {
  return sendSuccess(res, { user: req.user });
});

const updateProfile = asyncHandler(async (req: Request, res: Response) => {
  const user = await authService.updateProfile(req.user!.id, req.body);
  return sendSuccess(res, { user });
});

export const authController = {
  register,
  login,
  googleLogin,
  refresh,
  logout,
  me,
  updateProfile,
};
