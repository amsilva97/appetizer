"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { findUser } from "@/lib/auth/users";
import { getSession } from "@/lib/auth/session";
import { clientIpFromHeaders } from "@/lib/auth/ip";
import { formatRetryAfter, loginRateLimiter } from "@/lib/auth/rate-limit";

export interface LoginState {
  error?: string;
}

const INVALID = "Invalid username or password";
/**
 * Hash of a random throwaway password, same cost as real ones. Unknown
 * usernames are checked against it so they take as long as real ones.
 */
const DUMMY_HASH = "$2b$12$lV6ZO.D4ECK.BE8r8kPE3OD5xgZmMpVEgZkya4dUX0b0ZG930xeZK";

export async function login(
  _prev: LoginState,
  formData: FormData
): Promise<LoginState> {
  const username = (formData.get("username") as string | null)?.trim() ?? "";
  const password = (formData.get("password") as string | null) ?? "";
  const ip = clientIpFromHeaders(await headers());

  const limit = loginRateLimiter.check(ip, username);
  if (!limit.allowed) {
    return { error: `Too many sign-in attempts. Try again in ${formatRetryAfter(limit.retryAfterMs)}.` };
  }

  const user = findUser(username);
  // Unknown users still count as failures, so the limit can't be used to find real names.
  const match = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH) && !!user;
  if (!user || !match) {
    loginRateLimiter.recordFailure(ip, username);
    return { error: INVALID };
  }

  loginRateLimiter.recordSuccess(ip, username);
  // Only say an account is disabled to someone who knows its password.
  if (user.disabled) return { error: "Account is disabled" };

  const session = await getSession();
  session.username = user.username;
  session.role = user.role;
  session.loggedIn = true;
  await session.save();

  redirect("/");
}
