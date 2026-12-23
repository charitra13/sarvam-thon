const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const IST_DATE_PARTS = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "numeric",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

export function formatMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  const totalPaise = Math.round(n * 100);
  const sign = totalPaise < 0 ? "-" : "";
  const absPaise = Math.abs(totalPaise);
  const rupees = Math.floor(absPaise / 100);
  const paise = absPaise % 100;
  return `${sign}₹${rupees.toLocaleString("en-IN")}${paise ? `.${String(paise).padStart(2, "0")}` : ""}`;
}

export function formatBillDate(value) {
  if (typeof value !== "string") return "";
  const match = DATE_RE.exec(value.trim());
  if (!match) return "";
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return "";
  }
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export function formatTimestampDate(value) {
  if (!value) return "";
  const dt = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(dt.getTime())) return "";
  const parts = IST_DATE_PARTS.formatToParts(dt);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const year = parts.find((p) => p.type === "year")?.value;
  if (!day || !month || !year) return "";
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export function firstParam(value) {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return "";
}

export function parseBillSearchParams(searchParams = {}) {
  const sp = searchParams && typeof searchParams === "object" ? searchParams : {};
  const q = firstParam(sp.q).trim();
  const from = firstParam(sp.from).trim();
  const to = firstParam(sp.to).trim();
  const rawPage = firstParam(sp.page).trim();
  const page = /^\d+$/.test(rawPage) && Number(rawPage) >= 1 ? Number(rawPage) : 1;
  return { q, from, to, page, hasFilters: Boolean(q || from || to) };
}

export function billSearchHref(basePath, { q = "", from = "", to = "", page = 1 } = {}) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

export function billLabel(bill) {
  const number = typeof bill?.invoice_no === "string" ? bill.invoice_no.trim() : "";
  return number || `Bill ${bill.id}`;
}
