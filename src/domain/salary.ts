const units: Record<string, number> = {
  k: 1e3, thousand: 1e3, hazar: 1e3, hazaar: 1e3, "ہزار": 1e3,
  lac: 1e5, lacs: 1e5, lakh: 1e5, lakhs: 1e5, "لاکھ": 1e5,
  m: 1e6, million: 1e6, crore: 1e7, "کروڑ": 1e7,
};
const digit = (text: string) => text.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/٫/g, ".");
const amount = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*(${Object.keys(units).sort((a, b) => b.length - a.length).join("|")})?(?![\\p{L}\\d])`, "giu");

/**
 * Amounts in whole currency units: "3.5 lac" is 350000. In "3 to 4 lac" the unit covers both.
 * Returns an empty list when nothing is certain.
 */
export function parseAmounts(text: string): number[] {
  const found = [...digit(text).matchAll(amount)].map(([, number, unit]) => ({
    value: Number(number.replace(/,/g, "")), unit: unit ? units[unit.toLowerCase()] : undefined,
  }));
  return found.map(({ value, unit }, i) => {
    const next = found[i + 1];
    const shared = !unit && next?.unit && value < 1000 && value <= next.value ? next.unit : undefined;
    return Math.round(value * (unit ?? shared ?? 1));
  });
}

/** True when the number the AI understood is one the person's words can mean. */
export function amountMatches(value: number, quote: string) {
  const said = parseAmounts(quote);
  return said.includes(value);
}
