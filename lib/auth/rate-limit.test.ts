import { describe, expect, test } from "vitest";
import {
  BASE_LOCKOUT_MS,
  FREE_ATTEMPTS,
  IP_MAX_FAILURES,
  IP_WINDOW_MS,
  LoginRateLimiter,
  MAX_LOCKOUT_MS,
  formatRetryAfter,
} from "./rate-limit";

const IP = "203.0.113.7";

function failTimes(rl: LoginRateLimiter, n: number, user = "admin", ip: string | null = IP, now = 0) {
  for (let i = 0; i < n; i++) rl.recordFailure(ip, user, now);
}

describe("LoginRateLimiter", () => {
  test("allows the free attempts", () => {
    const rl = new LoginRateLimiter();
    failTimes(rl, FREE_ATTEMPTS - 1);
    expect(rl.check(IP, "admin", 0)).toEqual({ allowed: true });
  });

  test("locks the address and username out after the free attempts, doubling each time", () => {
    const rl = new LoginRateLimiter();
    failTimes(rl, FREE_ATTEMPTS + 1);
    expect(rl.check(IP, "admin", 0)).toEqual({ allowed: false, retryAfterMs: BASE_LOCKOUT_MS });
    rl.recordFailure(IP, "admin", 0);
    expect(rl.check(IP, "admin", 0)).toEqual({ allowed: false, retryAfterMs: BASE_LOCKOUT_MS * 2 });
    expect(rl.check(IP, "admin", BASE_LOCKOUT_MS * 2)).toEqual({ allowed: true });
  });

  test("caps the lockout", () => {
    const rl = new LoginRateLimiter();
    failTimes(rl, FREE_ATTEMPTS + 20);
    const r = rl.check(IP, "admin", 0);
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.retryAfterMs).toBe(MAX_LOCKOUT_MS);
  });

  test("ignores username case and surrounding spaces", () => {
    const rl = new LoginRateLimiter();
    failTimes(rl, FREE_ATTEMPTS + 1, " Admin ");
    expect(rl.check(IP, "admin", 0).allowed).toBe(false);
  });

  test("doesn't lock the same user out from another address", () => {
    const rl = new LoginRateLimiter();
    failTimes(rl, FREE_ATTEMPTS + 3);
    expect(rl.check("198.51.100.1", "admin", 0)).toEqual({ allowed: true });
  });

  test("a successful sign-in clears the count", () => {
    const rl = new LoginRateLimiter();
    failTimes(rl, FREE_ATTEMPTS - 1);
    rl.recordSuccess(IP, "admin");
    failTimes(rl, FREE_ATTEMPTS - 1);
    expect(rl.check(IP, "admin", 0)).toEqual({ allowed: true });
  });

  test("blocks an address that sprays many usernames", () => {
    const rl = new LoginRateLimiter();
    for (let i = 0; i < IP_MAX_FAILURES; i++) rl.recordFailure(IP, `user${i}`, 1000);
    const r = rl.check(IP, "someone-new", 1000);
    expect(r).toEqual({ allowed: false, retryAfterMs: IP_WINDOW_MS });
    expect(rl.check(IP, "someone-new", 1000 + IP_WINDOW_MS)).toEqual({ allowed: true });
  });

  test("treats a missing address as one shared bucket", () => {
    const rl = new LoginRateLimiter();
    failTimes(rl, FREE_ATTEMPTS + 1, "admin", null);
    expect(rl.check(null, "admin", 0).allowed).toBe(false);
  });
});

describe("formatRetryAfter", () => {
  test("rounds up to seconds, then minutes", () => {
    expect(formatRetryAfter(1)).toBe("1 second");
    expect(formatRetryAfter(30_000)).toBe("30 seconds");
    expect(formatRetryAfter(60_000)).toBe("1 minute");
    expect(formatRetryAfter(61_000)).toBe("2 minutes");
  });
});
