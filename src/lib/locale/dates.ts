import { LOCALE } from "@/config/locale";

const dateFormatter = new Intl.DateTimeFormat(LOCALE.intlLocale, {
  dateStyle: "long",
  timeZone: LOCALE.timeZone,
});
const dateTimeFormatter = new Intl.DateTimeFormat(LOCALE.intlLocale, {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: LOCALE.timeZone,
});

/** « 9 décembre 2026 » — toujours dans le fuseau Africa/Dakar, quel que soit le serveur. */
export function formatDate(date: Date): string {
  return dateFormatter.format(date);
}

/** « 9 décembre 2026 à 21:34 » — fuseau Africa/Dakar. */
export function formatDateTime(date: Date): string {
  return dateTimeFormatter.format(date);
}

const shortFormatter = new Intl.DateTimeFormat(LOCALE.intlLocale, {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: LOCALE.timeZone,
});

/** « 10 déc., 14:05 » — listes denses de la console, fuseau Africa/Dakar. */
export function formatShortDateTime(date: Date): string {
  return shortFormatter.format(date);
}

/** Ancienneté lisible : « il y a 5 min », « il y a 3 h », « il y a 2 j ». */
export function formatAge(date: Date, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 60_000));
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.floor(hours / 24)} j`;
}
