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
