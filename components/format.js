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
  const item = /^\d+$/.test(firstParam(sp.item)) ? firstParam(sp.item) : undefined;
  const one_off = firstParam(sp.one_off).trim() || undefined;
  return { q, from, to, page, item, one_off, hasFilters: Boolean(q || from || to || item || one_off) };
}

export function billSearchHref(basePath, { q = "", from = "", to = "", page = 1, item, one_off } = {}) {
  const params = new URLSearchParams();
  if (item) params.set("item", item);
  if (one_off) params.set("one_off", one_off);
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

// What tells two customers with the same name apart. A phone number stays on one line.
export const customerDetail = ({ phone, address }) => [phone?.replaceAll(" ", "\u00a0"), address].filter(Boolean).join(" · ");

// "1–23 Dec 2026", or just "Dec 2026" for a whole month.
export function formatDays(from, to) {
  const [day, month, year] = formatBillDate(from).split(" ");
  const end = formatBillDate(to);
  if (from === to) return end;
  if (from.slice(0, 7) !== to.slice(0, 7)) return `${day} ${month}${from.slice(0, 4) === to.slice(0, 4) ? "" : ` ${year}`} – ${end}`;
  const lastDay = new Date(Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)), 0)).getUTCDate();
  return day === "1" && Number(to.slice(8)) === lastDay ? `${month} ${year}` : `${day}–${end}`;
}

export function formatChange(now, before) {
  if (!before) return null;
  const exact = (now / before - 1) * 100;
  const percent = Math.abs(exact) < 1000 ? Math.round(exact * 10) / 10 : Math.round(exact);
  if (percent === 0) return { text: "0%", direction: "same" };
  return { text: `${percent > 0 ? "+" : "−"}${Math.abs(percent).toLocaleString("en-IN")}%`, direction: percent > 0 ? "up" : "down" };
}

export function formatMoneyShort(value) {
  const [size, unit] = [[1e7, "Cr"], [1e5, "L"], [1e3, "K"]].find(([limit]) => value >= limit) ?? [1, ""];
  return `₹${Number((value / size).toFixed(2)).toLocaleString("en-IN")}${unit}`;
}
