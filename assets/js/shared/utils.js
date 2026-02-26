import { ITEM_ALIASES, MEZANINOS } from "./constants.js";

export function toNumber(value, fallback = 0) {
  const normalized = typeof value === "string" ? value.replace(",", ".").trim() : value;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function detectItemsColumnIndex(headerRow, aliases = ITEM_ALIASES) {
  return (headerRow || []).findIndex((cell) => {
    const normalized = normalizeText(cell);
    return aliases.some((alias) => normalized.includes(alias));
  });
}

export function mezaninoFromAddress(address, mezaninos = MEZANINOS) {
  const value = String(address || "").trim().toUpperCase();
  const match = value.match(/^[A-Z]{2}(\d)/);
  if (!match) return null;

  const mezanino = "MZ" + match[1];
  return mezaninos.includes(mezanino) ? mezanino : null;
}

export function streetFromAddress(address) {
  const value = String(address || "").trim().toUpperCase();
  const match = value.match(/^[A-Z]{2}\d(\d{2})/);
  return match ? match[1] : null;
}

export function extractWaveNumbers(matrix, waveColumnIndex) {
  const numbers = new Set();

  (matrix || []).forEach((row) => {
    const raw = row && row[waveColumnIndex];
    if (raw === null || raw === undefined) return;

    const text = String(raw).trim();
    if (!text) return;

    const matches = text.match(/\d+/g);
    if (!matches) return;
    matches.forEach((value) => numbers.add(value));
  });

  return Array.from(numbers).sort((a, b) => Number(a) - Number(b));
}

export function formatDuration(hoursValue) {
  const totalMinutes = Math.max(0, Math.round(toNumber(hoursValue) * 60));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const parts = [];

  if (days > 0) parts.push(days + "d");
  if (hours > 0) parts.push(hours + "h");
  if (minutes > 0 || parts.length === 0) parts.push(minutes + "min");

  return parts.join(" ");
}

export function formatDateTime(date) {
  if (!(date instanceof Date)) return "-";
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}
