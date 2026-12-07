import { describe, expect, it } from "vitest";
import { fmtPrice } from "./price-format";

describe("fmtPrice", () => {
  it("shows decimal odds as before", () => {
    expect(fmtPrice(2.3, "odds")).toBe("2.30");
    expect(fmtPrice(15.12, "odds")).toBe("15.1");
  });
  it("shows chance and cents as 100 / odds", () => {
    expect(fmtPrice(2.3, "pct")).toBe("43%");
    expect(fmtPrice(2.3, "cents")).toBe("43¢");
    expect(fmtPrice(4, "pct")).toBe("25%");
  });
  it("keeps a decimal for long shots and floors tiny ones", () => {
    expect(fmtPrice(29.4, "pct")).toBe("3.4%");
    expect(fmtPrice(20, "cents")).toBe("5¢");
    expect(fmtPrice(250, "cents")).toBe("<1¢");
  });
  it("dashes missing prices", () => {
    expect(fmtPrice(null, "pct")).toBe("–");
    expect(fmtPrice(0, "odds")).toBe("–");
  });
});
