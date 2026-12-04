/**
 * Slows down password guessing on the login form. Two limits, both counting
 * failed attempts only:
 *
 * - Per address + username: the first FREE_ATTEMPTS failures are free, then
 *   each one locks that pair out for twice as long as the last (30 s, 1 min,
 *   2 min ... up to 15 min). Keyed on the pair so someone elsewhere can't lock
 *   the real user out by guessing at their name.
 * - Per address: at most IP_MAX_FAILURES failures in IP_WINDOW_MS across all
 *   usernames, so one address can't spray many accounts.
 *
 * A successful sign-in clears that pair's count. State is in memory: it
 * resets when the server restarts, which is fine for a single-process app.
 */

export const FREE_ATTEMPTS = 5;
export const BASE_LOCKOUT_MS = 30_000;
export const MAX_LOCKOUT_MS = 15 * 60_000;
export const IP_MAX_FAILURES = 20;
export const IP_WINDOW_MS = 15 * 60_000;
/** A pair with no failure for this long starts from zero again. */
const PAIR_RESET_MS = 60 * 60_000;
const MAX_ENTRIES = 10_000;

interface PairState {
  failures: number;
  lastFailure: number;
  lockedUntil: number;
}

interface IpState {
  failures: number;
  windowStart: number;
}

export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterMs: number };

export class LoginRateLimiter {
  private pairs = new Map<string, PairState>();
  private ips = new Map<string, IpState>();

  private static pairKey(ip: string | null, username: string): string {
    return `${ip ?? "unknown"}|${username.trim().toLowerCase()}`;
  }

  check(ip: string | null, username: string, now: number = Date.now()): RateLimitResult {
    const ipState = this.ips.get(ip ?? "unknown");
    if (ipState && now - ipState.windowStart < IP_WINDOW_MS && ipState.failures >= IP_MAX_FAILURES) {
      return { allowed: false, retryAfterMs: ipState.windowStart + IP_WINDOW_MS - now };
    }

    const pair = this.pairs.get(LoginRateLimiter.pairKey(ip, username));
    if (pair && pair.lockedUntil > now) {
      return { allowed: false, retryAfterMs: pair.lockedUntil - now };
    }
    return { allowed: true };
  }

  recordFailure(ip: string | null, username: string, now: number = Date.now()): void {
    const ipKey = ip ?? "unknown";
    const ipState = this.ips.get(ipKey);
    if (!ipState || now - ipState.windowStart >= IP_WINDOW_MS) {
      this.ips.set(ipKey, { failures: 1, windowStart: now });
    } else {
      this.ips.set(ipKey, { ...ipState, failures: ipState.failures + 1 });
    }

    const key = LoginRateLimiter.pairKey(ip, username);
    const prev = this.pairs.get(key);
    const failures = prev && now - prev.lastFailure < PAIR_RESET_MS ? prev.failures + 1 : 1;
    const over = failures - FREE_ATTEMPTS;
    const lockout = over > 0 ? Math.min(BASE_LOCKOUT_MS * 2 ** (over - 1), MAX_LOCKOUT_MS) : 0;
    this.pairs.set(key, { failures, lastFailure: now, lockedUntil: now + lockout });

    this.prune(now);
  }

  recordSuccess(ip: string | null, username: string): void {
    this.pairs.delete(LoginRateLimiter.pairKey(ip, username));
  }

  /** Drop expired entries, and the oldest ones if there are still too many. */
  private prune(now: number): void {
    if (this.pairs.size + this.ips.size <= MAX_ENTRIES) return;
    for (const [k, v] of this.pairs) {
      if (now - v.lastFailure >= PAIR_RESET_MS && v.lockedUntil <= now) this.pairs.delete(k);
    }
    for (const [k, v] of this.ips) {
      if (now - v.windowStart >= IP_WINDOW_MS) this.ips.delete(k);
    }
    for (const map of [this.pairs, this.ips] as Map<string, unknown>[]) {
      while (map.size > MAX_ENTRIES / 2) {
        const oldest = map.keys().next().value;
        if (oldest === undefined) break;
        map.delete(oldest);
      }
    }
  }
}

/** "30 seconds", "2 minutes": how long until they can try again. */
export function formatRetryAfter(ms: number): string {
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

/** The one limiter for the login form, shared across requests. */
export const loginRateLimiter = new LoginRateLimiter();
