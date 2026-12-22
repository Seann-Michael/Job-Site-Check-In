import { describe, expect, it } from "vitest";
import {
  changedEntries,
  formatJobDate,
  jobColumns,
  jobMetadata,
  localToday,
  parseJobTasks,
} from "../lib/jobRecord";
import { contactProblem, isValidPhone, isValidWebsite } from "../lib/validation";

describe("job tasks", () => {
  it("round-trips a task through the text[] column", () => {
    const task = { id: "1", title: "Clean gutters", completed: true, createdAt: "2026-12-21T00:00:00Z" };
    const stored = jobColumns({ tasks: [task] }).tasks;
    expect(parseJobTasks(stored)[0]).toMatchObject(task);
  });
  it("reads plain strings and recovers titles stored one character per key", () => {
    const broken = JSON.stringify({ ...Array.from("Pour slab"), completed: true });
    const tasks = parseJobTasks(["Set forms", broken, "", null]);
    expect(tasks.map((t) => [t.title, t.completed])).toEqual([
      ["Set forms", false],
      ["Pour slab", true],
    ]);
  });
});

describe("job saving", () => {
  it("puts notes, checklist and activity in metadata and keeps unknown keys", () => {
    const meta = jobMetadata({ metadata: { phase: "x" }, notes: [1], checklist: [2], activityLog: [3] });
    expect(meta).toMatchObject({ phase: "x", notes: [1], checklist: [2], activity_log: [3] });
  });
  it("sends only what changed", () => {
    const base = { name: "A", status: "active", tasks: [] };
    expect(changedEntries(jobColumns(base), jobColumns({ ...base, status: "completed" }))).toEqual({
      status: "completed",
    });
  });
});

describe("dates", () => {
  it("shows a date-only value as that calendar day", () => {
    expect(formatJobDate("2026-12-20")).toBe(new Date(2026, 11, 20).toLocaleDateString());
    expect(formatJobDate(undefined)).toBe("Not set");
    expect(formatJobDate("nonsense")).toBe("Not set");
  });
  it("uses the local day", () => {
    expect(localToday(new Date(2026, 11, 21, 23, 30))).toBe("2026-12-21");
  });
});

describe("contact checks", () => {
  it("rejects what the QA pass was able to save", () => {
    expect(isValidPhone("abc123")).toBe(false);
    expect(contactProblem({ email: "not-an-email" })).toMatch(/email/);
    expect(isValidWebsite("not a url")).toBe(false);
  });
  it("accepts ordinary values and blanks", () => {
    expect(contactProblem({ phone: "(216) 555-0100", email: "a@b.co", website: "example.com" })).toBeNull();
    expect(contactProblem({ phone: "", email: "" })).toBeNull();
  });
});
