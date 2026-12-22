import bcrypt from "bcryptjs";
import { Role, type User } from "@prisma/client";
import { getFirebaseAuth } from "../../config/firebase";
import { prisma } from "../../config/prisma";
import { AppError } from "../../utils/AppError";
import { signToken, verifyToken } from "../../utils/jwt";
import type { GoogleLoginInput, LoginInput, RegisterInput, UpdateProfileInput } from "./auth.validation";

const USER_SELECT = {
  id: true,
  name: true,
  email: true,
  avatarUrl: true,
  role: true,
  isBlocked: true,
  createdAt: true,
} as const;

type PublicUser = Pick<User, keyof typeof USER_SELECT>;

const toPublicUser = (user: PublicUser): PublicUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
  avatarUrl: user.avatarUrl,
  role: user.role,
  isBlocked: user.isBlocked,
  createdAt: user.createdAt,
});

const issueAuthResult = (user: PublicUser) => ({
  user: toPublicUser(user),
  accessToken: signToken("access", user.id),
  refreshToken: signToken("refresh", user.id),
});

const register = async (input: RegisterInput) => {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    throw new AppError(409, "An account with this email already exists.", [
      { field: "email", message: "This email is already registered." },
    ]);
  }

  const passwordHash = await bcrypt.hash(input.password, 10);
  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash,
      role: input.role === "OWNER" ? Role.OWNER : Role.PLAYER,
    },
    select: USER_SELECT,
  });

  return issueAuthResult(user);
};

const login = async (input: LoginInput) => {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user || !user.passwordHash) {
    throw new AppError(401, "Invalid email or password.");
  }
  if (user.isBlocked) {
    throw new AppError(403, "Your account has been blocked. Contact support.");
  }

  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, "Invalid email or password.");
  }

  return issueAuthResult(user);
};

const googleLogin = async (input: GoogleLoginInput) => {
  const firebaseAuth = getFirebaseAuth();
  let decoded;
  try {
    decoded = await firebaseAuth.verifyIdToken(input.idToken);
  } catch {
    throw new AppError(401, "Invalid or expired Google sign-in token.");
  }

  const email = decoded.email?.toLowerCase();
  if (!email) {
    throw new AppError(400, "Your Google account did not provide an email address.");
  }

  let user = await prisma.user.findUnique({ where: { email } });

  if (user) {
    if (user.isBlocked) {
      throw new AppError(403, "Your account has been blocked. Contact support.");
    }
    if (!user.firebaseUid || (!user.avatarUrl && decoded.picture)) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          firebaseUid: user.firebaseUid ?? decoded.uid,
          avatarUrl: user.avatarUrl ?? decoded.picture ?? null,
        },
      });
    }
  } else {
    user = await prisma.user.create({
      data: {
        name: decoded.name || email.split("@")[0],
        email,
        firebaseUid: decoded.uid,
        avatarUrl: decoded.picture ?? null,
        role: Role.PLAYER,
      },
    });
  }

  return issueAuthResult(user);
};

const refresh = async (refreshToken?: string) => {
  if (!refreshToken) {
    throw new AppError(401, "No refresh token found. Please log in again.");
  }

  let payload: { sub: string };
  try {
    payload = verifyToken("refresh", refreshToken);
  } catch {
    throw new AppError(401, "Refresh token is invalid or expired. Please log in again.");
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: USER_SELECT });
  if (!user) throw new AppError(401, "User account no longer exists.");
  if (user.isBlocked) throw new AppError(403, "Your account has been blocked. Contact support.");

  return { user, accessToken: signToken("access", user.id) };
};

const updateProfile = async (userId: string, input: UpdateProfileInput) => {
  return prisma.user.update({
    where: { id: userId },
    data: { name: input.name, avatarUrl: input.avatarUrl || null },
    select: USER_SELECT,
  });
};

export const authService = {
  register,
  login,
  googleLogin,
  refresh,
  updateProfile,
};
