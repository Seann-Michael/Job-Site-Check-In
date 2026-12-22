type Row = Record<string, any>;

/**
 * Conversions between a `jobs` row and the shape the job page works with.
 *
 * `jobs.tasks` is a text[] column, and there are no columns for the checklist
 * or the activity log. Tasks are therefore stored as one JSON string per
 * element, and the checklist and activity log live in `jobs.metadata`.
 */

export interface JobTaskRecord {
  id: string;
  title: string;
  completed: boolean;
  assignedTo?: string;
  dueDate?: string;
  dueTime?: string;
  createdAt: string;
  completedAt?: string;
  completedBy?: string;
}

/** Newest entries kept per job, so metadata cannot grow without limit. */
export const MAX_ACTIVITY_ENTRIES = 200;

const asRecord = (value: unknown): Row | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Row)
    : null;

/**
 * Rebuild a title from a task that was once spread character by character
 * (`{"0":"L","1":"a",…}`), which older versions of the job page did to plain
 * string tasks when they were ticked.
 */
function titleFromCharacters(record: Row): string {
  let title = "";
  for (let i = 0; typeof record[String(i)] === "string"; i += 1) {
    title += record[String(i)];
  }
  return title;
}

export function parseJobTask(raw: unknown, index: number): JobTaskRecord | null {
  let record = asRecord(raw);
  if (!record && typeof raw === "string") {
    const text = raw.trim();
    if (!text) return null;
    if (text.startsWith("{")) {
      try {
        record = asRecord(JSON.parse(text));
      } catch {
        record = null;
      }
    }
    if (!record) {
      return { id: `task-${index}`, title: text, completed: false, createdAt: "" };
    }
  }
  if (!record) return null;
  const title = String(record.title || titleFromCharacters(record)).trim();
  if (!title) return null;
  return {
    id: String(record.id || `task-${index}`),
    title,
    completed: record.completed === true,
    assignedTo: record.assignedTo || undefined,
    dueDate: record.dueDate || undefined,
    dueTime: record.dueTime || undefined,
    createdAt: record.createdAt || "",
    completedAt: record.completedAt || undefined,
    completedBy: record.completedBy || undefined,
  };
}

export function parseJobTasks(raw: unknown): JobTaskRecord[] {
  return Array.isArray(raw)
    ? raw
        .map((item, index) => parseJobTask(item, index))
        .filter((task): task is JobTaskRecord => task !== null)
    : [];
}

/** The persisted form of the fields the job page can change. */
export function jobColumns(job: Row): Record<string, unknown> {
  return {
    name: job.name,
    description: job.description,
    status: job.status,
    completed_at: job.completed_at ?? null,
    client_contact: job.client_contact ?? null,
    tasks: (job.tasks || []).map((task: unknown) => JSON.stringify(task)),
  };
}

export function jobMetadata(job: Row): Record<string, unknown> {
  return {
    ...(asRecord(job.metadata) || {}),
    tags: job.tags || [],
    keywords: job.keywords || [],
    notes: job.notes || [],
    checklist: job.checklist || [],
    activity_log: (job.activityLog || []).slice(0, MAX_ACTIVITY_ENTRIES),
  };
}

/** Only the entries of `next` whose value differs from `prev`. */
export function changedEntries(
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(next).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(prev[key]),
    ),
  );
}

/**
 * Format a date for display. Date-only values ("2026-12-20") are calendar
 * days: `new Date()` reads them as UTC midnight, which shows the day before
 * anywhere west of Greenwich.
 */
export function formatJobDate(value: string | null | undefined): string {
  if (!value) return "Not set";
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = day
    ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]))
    : new Date(value);
  return Number.isNaN(date.getTime()) ? "Not set" : date.toLocaleDateString();
}

/** Today as YYYY-MM-DD in the user's own time zone. */
export function localToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
