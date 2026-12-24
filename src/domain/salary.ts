const units: Record<string, number> = {
  k: 1e3, thousand: 1e3, grand: 1e3, hazar: 1e3, hazaar: 1e3, hazaron: 1e3, "ہزار": 1e3, "हज़ार": 1e3, "हजार": 1e3, "ألف": 1e3, "الف": 1e3, "آلاف": 1e3,
  lac: 1e5, lacs: 1e5, lakh: 1e5, lakhs: 1e5, "لاکھ": 1e5,
  m: 1e6, million: 1e6, crore: 1e7, "کروڑ": 1e7,
};
const ones = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const tens = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const spelled = new RegExp(`\\b(?:${[...ones, ...tens].join("|")})(?:(?:[\\s-]+|(?<=hundred)\\s+and\\s+)(?:${[...ones, ...tens, "hundred"].join("|")}))*\\b`, "gi");
/** "twenty five thousand" becomes "25 thousand", since people say amounts out loud on a call. */
const numerals = (text: string) => text.replace(spelled, (words) => {
  let total = 0;
  for (const word of words.toLowerCase().split(/[\s-]+/)) {
    if (word === "hundred") total *= 100;
    else if (tens.includes(word)) total += 20 + 10 * tens.indexOf(word);
    else if (word !== "and") total += ones.indexOf(word);
  }
  return String(total);
});
const digit = (text: string) => text.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/٫/g, ".");
const amount = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*(${Object.keys(units).sort((a, b) => b.length - a.length).join("|")})?(?![\\p{L}\\d])`, "giu");

/**
 * Amounts in whole currency units: "25k" is 25000. In "20 to 25 thousand" the unit covers both.
 * Returns an empty list when nothing is certain.
 */
export function parseAmounts(text: string): number[] {
  const found = [...numerals(digit(text)).matchAll(amount)].map(([, number, unit]) => ({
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
