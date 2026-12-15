import { describe, expect, it } from "vitest";
import {
  BulkHkStatusRequest,
  HousekeepingBoardQuery,
  InvoicePrintQuery,
} from "@tpn/contracts";
import {
  dateOnly,
  dateTime,
  documentHtml,
  escapeHtml,
  fields,
  table,
  usd,
  vnd,
} from "../src/print/print.helpers";

describe("print text and contract boundaries", () => {
  it.each([
    ["090123", "123456", "<p>Điện thoại: 090123 · MST: 123456</p>"],
    ["090123", "", "<p>Điện thoại: 090123</p>"],
    ["", "123456", "<p>MST: 123456</p>"],
    ["", "", ""],
    ["  ", " \t", ""],
  ])("omits empty hotel contact fields (%s, %s)", (phone, taxCode, contact) => {
    const html = documentHtml(
      "Test",
      { name: "Hotel", address: "Address", phone, taxCode },
      "",
    );
    expect(html).toContain(
      `<header><h2>Hotel</h2><p>Address</p>${contact}</header>`,
    );
  });
  it("escapes text including attribute delimiters", () => {
    expect(escapeHtml(`<script>"'&</script>`)).toBe(
      "&lt;script&gt;&quot;&#39;&amp;&lt;/script&gt;",
    );
    expect(fields([["<label>", '<img onerror="alert(1)">']])).not.toContain(
      "<img",
    );
    expect(table(["<script>"], [["<img>"]])).toContain("&lt;img&gt;");
    expect(
      documentHtml(
        "<img>",
        { name: "<script>", address: "&", phone: '"', taxCode: "'" },
        "",
      ),
    ).not.toContain("<script>");
  });
  it("formats integer VND and USD cents without floating point", () => {
    expect(vnd(1150000n)).toBe("1.150.000 ₫");
    expect(usd(4800n)).toBe("$48.00");
    expect(usd(-1n)).toBe("-$0.01");
    expect(usd(999999999999n)).toBe("$9999999999.99");
  });
  it("formats hotel time even when the process uses Honolulu", () => {
    expect(dateTime(new Date("2026-12-13T17:01:00Z"))).toBe("14/12/2026 00:01");
    expect(dateOnly(new Date("1990-05-15T00:00:00Z"))).toBe("15/05/1990");
    expect(dateTime(null)).toBe("");
  });
  it("validates filters, unique IDs and explicit query booleans", () => {
    expect(HousekeepingBoardQuery.parse({ floor: "0" })).toEqual({ floor: 0 });
    for (const floor of ["abc", "-1", "1.5"])
      expect(HousekeepingBoardQuery.safeParse({ floor }).success).toBe(false);
    expect(
      BulkHkStatusRequest.safeParse({ roomIds: [], status: "CLEAN" }).success,
    ).toBe(false);
    expect(
      InvoicePrintQuery.parse({ hidePrice: "", combined: "false" }),
    ).toEqual({ hidePrice: true, combined: false });
    expect(InvoicePrintQuery.safeParse({ hidePrice: "yes" }).success).toBe(
      false,
    );
    expect(InvoicePrintQuery.safeParse({ currency: "EUR" }).success).toBe(
      false,
    );
  });
});
