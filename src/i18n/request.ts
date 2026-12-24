import { getRequestConfig } from "next-intl/server";
import { brand } from "@/config/brand";
import messages from "@/messages/en.json";
import { locale } from "./locales";

/** Puts the working names into the text, so translators see {product} and not a fixed name. */
export function withBrand<T>(value: T): T {
  if (typeof value === "string") {
    return value.replace(/\{(product|candidateAgent|employerAgent)\}/g, (_, key: keyof typeof brand) => brand[key]) as T;
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withBrand(v)])) as T;
  }
  return value;
}

export default getRequestConfig(async () => ({ locale, messages: withBrand(messages), timeZone: "Asia/Karachi" }));
