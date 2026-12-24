import { describe, expect, it } from "vitest";
import { findQuote } from "./quote";
import { hasPersonalDetail, redactCv, removeCnic } from "./redaction";
import { amountMatches, parseAmounts } from "./salary";

describe("salary", () => {
  it.each([
    ["3.5 lac", [350000]], ["3 se 4 lakh", [300000, 400000]], ["350k", [350000]], ["PKR 350,000", [350000]],
    ["۳.۵ لاکھ", [350000]], ["$2,500 a month", [2500]], ["80 hazar", [80000]], ["250k-300k", [250000, 300000]],
    ["1 million", [1000000]], ["market rate", []],
  ])("reads %s", (text, expected) => expect(parseAmounts(text)).toEqual(expected));

  it("does not accept an amount the person did not say", () => {
    expect(amountMatches(350000, "3.5 lac")).toBe(true);
    expect(amountMatches(3500000, "3.5 lac")).toBe(false);
    expect(amountMatches(100000, "competitive")).toBe(false);
  });
});

describe("quotes", () => {
  const said = ["Payments ka system maine  khud design kiya tha"];
  it("accepts real words, whatever the spacing or case", () => {
    expect(findQuote("payments ka system maine khud", said, null)).toBe("conversation");
    expect(findQuote("Led a team of 4", said, "Led a team\nof 4 engineers")).toBe("cv");
  });
  it("rejects invented or empty ones", () => {
    expect(findQuote("designed AWS infrastructure", said, "CV")).toBeNull();
    expect(findQuote(" ", said, null)).toBeNull();
  });
});

describe("redaction", () => {
  it("removes personal details from a typical local CV and keeps the work", () => {
    const clean = redactCv(`Ayesha Khan
Father's Name: Imran Khan
CNIC: 35202-1234567-8
Date of Birth: 12 March 1997 | Religion: Islam
Marital Status
Single
Address: House 12, Street 4, DHA Phase 5, Lahore
Phone: 0300-1234567  +92 321 7654321
ayesha.khan@example.com
Experience
Backend Engineer, 2021-2024, built payments handling 40,000 orders a day`);
    for (const gone of ["Imran", "35202", "1997", "Islam", "Single", "DHA", "1234567", "7654321", "@"]) expect(clean).not.toContain(gone);
    expect(clean).toContain("Backend Engineer, 2021-2024, built payments handling 40,000 orders a day");
  });
  it("removes CNIC numbers from messages in either set of digits, and leaves salaries alone", () => {
    expect(removeCnic("mera cnic 3520212345678 hai")).toBe("mera cnic [removed] hai");
    expect(removeCnic("۳۵۲۰۲-۱۲۳۴۵۶۷-۸")).toBe("[removed]");
    expect(removeCnic("350000 se 450000")).toBe("350000 se 450000");
  });
  it("spots personal details in a profile line without blocking ordinary work", () => {
    for (const bad of ["Married with two children", "Call 0300 1234567", "Is a Muslim", "28 years old"]) expect(hasPersonalDetail(bad), bad).toBe(true);
    for (const fine of ["Managed a team of 3", "Designed address search for deliveries", "5 years of Python", "Built an average-age report"]) expect(hasPersonalDetail(fine), fine).toBe(false);
  });
});
