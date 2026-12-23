import type { Request, Response } from "express";
import { asyncHandler } from "../../utils/asyncHandler";
import { sendSuccess } from "../../utils/apiResponse";
import { clearAuthCookies, REFRESH_COOKIE_NAME, setAuthCookies, setTokenCookie } from "../../utils/jwt";
import { authService } from "./auth.service";

const register = asyncHandler(async (req: Request, res: Response) => {
  const { user, accessToken, refreshToken } = await authService.register(req.body);
  setAuthCookies(res, accessToken, refreshToken);
  return sendSuccess(res, { statusCode: 201, message: "Account created successfully", data: { user } });
});

const login = asyncHandler(async (req: Request, res: Response) => {
  const { user, accessToken, refreshToken } = await authService.login(req.body);
  setAuthCookies(res, accessToken, refreshToken);
  return sendSuccess(res, { statusCode: 200, message: "Logged in successfully", data: { user } });
});

const googleLogin = asyncHandler(async (req: Request, res: Response) => {
  const { user, accessToken, refreshToken } = await authService.googleLogin(req.body);
  setAuthCookies(res, accessToken, refreshToken);
  return sendSuccess(res, { statusCode: 200, message: "Logged in with Google successfully", data: { user } });
});

const refresh = asyncHandler(async (req: Request, res: Response) => {
  const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
  const { user, accessToken } = await authService.refresh(refreshToken);
  setTokenCookie(res, "access", accessToken);
  return sendSuccess(res, { statusCode: 200, message: "Session refreshed successfully", data: { user } });
});

const logout = asyncHandler(async (_req: Request, res: Response) => {
  clearAuthCookies(res);
  return sendSuccess(res, { statusCode: 200, message: "Logged out successfully", data: null });
});

const me = asyncHandler(async (req: Request, res: Response) => {
  return sendSuccess(res, { statusCode: 200, message: "Authenticated user fetched", data: { user: req.user } });
});

const updateProfile = asyncHandler(async (req: Request, res: Response) => {
  const user = await authService.updateProfile(req.user!.id, req.body);
  return sendSuccess(res, { statusCode: 200, message: "Profile updated successfully", data: { user } });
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
