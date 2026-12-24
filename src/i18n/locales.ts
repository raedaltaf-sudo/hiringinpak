/** Add a language by adding it here and in src/messages. Only English is switched on. */
export const directions = { en: "ltr", ur: "rtl" } as const;
export type Locale = keyof typeof directions;
export const locale: Locale = "en";
