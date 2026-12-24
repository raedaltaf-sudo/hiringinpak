import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import messages from "@/messages/en.json";
import { withBrand } from "./request";

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
  .flatMap((entry) => (entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]));
const components = files("src").filter((file) => file.endsWith(".tsx"));

describe("interface text", () => {
  it("fills in every working name", () => {
    expect(JSON.stringify(withBrand(messages))).not.toMatch(/\{(product|\w+Agent)\}/);
  });

  it("does not repeat the working names outside the brand file", () => {
    const text = JSON.stringify(messages) + components.map((file) => readFileSync(file, "utf8")).join();
    expect(text).not.toMatch(/HiringInDubai|\bSana\b|\bBilal\b/);
  });

  it("uses layout classes that also work right to left", () => {
    const physical = /(?<![\w-])(?:[mp][lr]|left|right|border-[lr]|rounded-[lr]|rounded-[tb][lr])-|text-(?:left|right)\b/;
    expect(components.filter((file) => physical.test(readFileSync(file, "utf8")))).toEqual([]);
  });
});
