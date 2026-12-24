/** Removes details we promise not to keep. Rules only, so it behaves the same every time. */
const D = "[0-9۰-۹٠-٩]";
const cnic = new RegExp(`(?<!${D})${D}{5}[-–\\s]?${D}{7}[-–\\s]?${D}(?!${D})`, "g");
/** Emirates ID, for example 784-1990-1234567-1, then Aadhaar in its printed groups of four. */
const emiratesId = new RegExp(`(?<!${D})(?:784|۷۸۴|٧٨٤)[-–\\s]?${D}{4}[-–\\s]?${D}{7}[-–\\s]?${D}(?!${D})`, "g");
const aadhaar = new RegExp(`(?<!${D}|${D}[-\\s])${D}{4}[-\\s]${D}{4}[-\\s]${D}{4}(?![-\\s]?${D})`, "g");
const ids = [emiratesId, cnic, aadhaar];
const email = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu;
const phone = new RegExp(`(?<!${D})(?:(?:\\+|00)971[\\s()-]*0?|0)5${D}[\\s)-]*${D}{3}[\\s-]*${D}{4}(?!${D})|(?<!${D})(?:(?:\\+|00)?(?:92|۹۲)[\\s(-]*)?[(]?[0۰]?[)\\s-]*[3۳]${D}{2}[)\\s-]*${D}{3}[\\s-]*${D}{4}(?!${D})|(?<!${D})\\+${D}{1,3}(?:[\\s()-]*${D}){8,12}(?!${D})`, "g");

/** "Father's Name: ...", and the same labels with the value on the next line. */
const label = "(?:father|husband|guardian)(?:['’]?s)?\\s*name|date\\s*of\\s*birth|d\\.?o\\.?b\\.?|birth\\s*date|age|gender|sex|religion|sect|caste|marital\\s*status|nationality|citizenship|place\\s*of\\s*birth|civil\\s*status|visa\\s*(?:status|type)|emirates\\s*id(?:\\s*(?:no|number|#)\\.?)?|domicile|c\\.?n\\.?i\\.?c\\.?(?:\\s*(?:no|number|#)\\.?)?|passport(?:\\s*(?:no|number|#)\\.?)?|(?:home|postal|permanent|present|current|residential)?\\s*address";
const labelledWithValue = new RegExp(`(^|[\\n|•·,;])[ \\t]*(?:${label})[ \\t]*[:：–-][ \\t]*[^\\n|•·]+`, "gi");
const labelledThenLine = new RegExp(`(^|\\n)[ \\t]*(?:${label})[ \\t]*[:：]?[ \\t]*\\n[^\\n]+`, "gi");

export const REMOVED = "[removed]";

/** Identity numbers from the countries most of our candidates come from. */
export const removeIds = (text: string) => ids.reduce((left, id) => left.replace(id, REMOVED), text);

export function redactCv(text: string) {
  return removeIds(text
    .replace(/\r\n?/g, "\n")
    .replace(labelledThenLine, `$1${REMOVED}`)
    .replace(labelledWithValue, `$1${REMOVED}`))
    .replace(email, REMOVED).replace(phone, REMOVED)
    .replace(/\n{3,}/g, "\n\n").trim();
}

/** A profile line must not carry contact or identity numbers, or say who someone is instead of what they do. */
export function hasPersonalDetail(text: string) {
  const personal = /\b(?:cnic|emirates id|nationality|passport (?:no|number|holder)|(?:husband|wife|spouse|family)(?:[’']s)? visa|unmarried|marital status|married|shadi ?shuda|divorced|widow(?:ed)?|pregnan\w*|years old|date of birth|sunni|shia|ahmadi|(?:is|am) (?:a )?(?:muslim|christian|hindu|sikh|male|female))\b/i;
  return personal.test(text) || [...ids, email, phone].some((pattern) => text.search(pattern) >= 0);
}
