const getSchedulerTimezone = () => process.env.SCHEDULER_TIMEZONE || "Asia/Kolkata";

const pad2 = (n) => String(n).padStart(2, "0");

const todayDateString = (timeZone = getSchedulerTimezone()) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;

  return `${year}-${month}-${day}`;
};

const toUtcMidnightMs = (dateStr) => {
  if (!dateStr) return NaN;
  const normalized = String(dateStr).slice(0, 10);
  const match = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    const parsed = new Date(dateStr);
    if (Number.isNaN(parsed.getTime())) return NaN;
    return Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
  }
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
};

const addDays = (dateStr, days) => {
  const baseMs = toUtcMidnightMs(dateStr);
  if (Number.isNaN(baseMs)) return null;
  const target = new Date(baseMs + days * 86400000);
  return `${target.getUTCFullYear()}-${pad2(target.getUTCMonth() + 1)}-${pad2(target.getUTCDate())}`;
};

const diffDays = (laterDateStr, earlierDateStr) => {
  const laterMs = toUtcMidnightMs(laterDateStr);
  const earlierMs = toUtcMidnightMs(earlierDateStr);
  if (Number.isNaN(laterMs) || Number.isNaN(earlierMs)) return null;
  return Math.round((laterMs - earlierMs) / 86400000);
};

module.exports = {
  getSchedulerTimezone,
  todayDateString,
  addDays,
  diffDays,
};
