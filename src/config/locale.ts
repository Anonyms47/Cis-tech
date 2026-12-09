/** Configuration locale centralisée — marché principal : Sénégal (Dakar). */
export const LOCALE = {
  language: "fr",
  /** Balise BCP 47 utilisée pour le formatage (Intl). */
  intlLocale: "fr-SN",
  htmlLang: "fr",
  currency: "XOF",
  /** Le franc CFA n'a pas de subdivision utilisée : montants entiers. */
  currencyFractionDigits: 0,
  timeZone: "Africa/Dakar",
  country: "SN",
  phoneCountryCode: "+221",
} as const;
