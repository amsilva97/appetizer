import { describe, expect, test } from "vitest";
import { describeStatus } from "./use-ping";

describe("describeStatus", () => {
  test("online shows code and timing", () => {
    expect(describeStatus({ status: "online", code: 200, ms: 34 })).toEqual({ status: "online", detail: "Online · HTTP 200 · 34 ms" });
  });
  test("5xx is an error", () => {
    expect(describeStatus({ status: "error", code: 503 })).toEqual({ status: "error", detail: "Error · HTTP 503" });
  });
  test("offline gives the reason", () => {
    expect(describeStatus({ status: "offline", reason: "timed out" })).toEqual({ status: "offline", detail: "Offline · timed out" });
  });
  test("a failed check says so", () => {
    expect(describeStatus({ error: "Status check not found" })).toEqual({ status: "offline", detail: "Couldn't check · Status check not found" });
  });
});
