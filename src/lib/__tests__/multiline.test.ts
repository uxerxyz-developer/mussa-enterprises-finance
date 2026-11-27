import { describe, it, expect } from "vitest";
import { entryFunds, cashFlow, chequeLines, paymentLines, paymentSummaryText, signedForAccount, type Entry, type Data } from "@/lib/db";
const base = { id: "x", date: "2026-11-14", particulars: "", voucherNo: 1, createdAt: "" } as const;

describe("paymentLines() / paymentSummaryText() (v1.7.3, display only)", () => {
  const d = { banks: [{ id: "hbl", name: "HBL", openingBalance: 0, createdAt: "" }] } as unknown as Data;

  it("a legacy single-method voucher still shows as one line", () => {
    const e = { ...base, type: "outward", amount: 50000, method: "cheque", chequeNo: "123", bankId: "hbl", chequeStatus: "pending" } as Entry;
    expect(paymentLines(d, e)).toEqual([{ label: "Cheque · HBL", amount: 50000, state: "pending", chequeNo: "123", bank: "HBL" }]);
    expect(paymentSummaryText(d, e)).toBe("Cheque · HBL (pending) Rs 50,000");
  });

  it("a new-panel voucher breaks out every line, each with its own state", () => {
    const e = {
      ...base, type: "inward", amount: 250000, usesPaymentPanel: true, cashAmount: 100000,
      depositCheques: [{ id: "c1", chequeNo: "9", bank: "Meezan", date: "2026-11-14", amount: 150000, depositBankId: "hbl", status: "bounced" }],
    } as Entry;
    expect(paymentLines(d, e)).toEqual([
      { label: "Cash", amount: 100000, state: "cleared" },
      { label: "Meezan #9 → HBL", amount: 150000, state: "bounced", chequeNo: "9", bank: "Meezan" },
    ]);
  });
});

describe("signedForAccount() partial bounce (v1.7.3)", () => {
  it("a legacy single-cheque voucher still restores the whole amount on bounce, as before", () => {
    const e = { ...base, type: "inward", accountId: "a", amount: 100000, method: "cheque", chequeStatus: "bounced" } as Entry;
    expect(signedForAccount(e)).toBe(0);
  });

  it("a multi-line Receive with one of two cheques bounced only backs out that cheque's share", () => {
    const e = {
      ...base, type: "inward", accountId: "a", amount: 300000, usesPaymentPanel: true, cashAmount: 100000,
      depositCheques: [
        { id: "c1", chequeNo: "1", bank: "HBL", date: "2026-11-14", amount: 100000, depositBankId: "hbl", status: "cleared" },
        { id: "c2", chequeNo: "2", bank: "UBL", date: "2026-11-14", amount: 100000, depositBankId: "hbl", status: "bounced" },
      ],
    } as Entry;
    // 300,000 total − 100,000 bounced = 200,000 reduces the party's receivable.
    expect(signedForAccount(e)).toBe(-200000);
  });
});

describe("settled kept-in-hand cheques (v1.7.7)", () => {
  it("an unsettled kept-in-hand cheque still has zero own-fund effect", () => {
    const e = { ...base, type: "inward", accountId: "a", amount: 100000, usesPaymentPanel: true, tpCheques: [{ id: "c1", chequeNo: "1", bank: "HBL", date: "2026-11-14", amount: 100000 }] } as Entry;
    expect(entryFunds(e)).toEqual([]);
  });

  it("depositing a kept-in-hand cheque later adds its own pending fund move, on its own", () => {
    const e = {
      ...base, type: "inward", accountId: "a", amount: 100000, usesPaymentPanel: true,
      tpCheques: [{ id: "c1", chequeNo: "1", bank: "HBL", date: "2026-11-14", amount: 100000, settled: { kind: "deposit" as const, bankId: "mcb", status: "pending" as const } }],
    } as Entry;
    expect(entryFunds(e)).toEqual([{ fund: "mcb", delta: 100000, state: "pending" }]);
  });

  it("cashing a kept-in-hand cheque moves it into Cash in Hand instead", () => {
    const e = {
      ...base, type: "inward", accountId: "a", amount: 50000, usesPaymentPanel: true,
      tpCheques: [{ id: "c1", chequeNo: "1", bank: "HBL", date: "2026-11-14", amount: 50000, settled: { kind: "cash" as const, status: "cleared" as const } }],
    } as Entry;
    expect(entryFunds(e)).toEqual([{ fund: "cash", delta: 50000, state: "cleared" }]);
  });

  it("a settled cheque shows up in chequeLines() for marking cleared/bounced", () => {
    const d = { banks: [{ id: "mcb", name: "MCB", openingBalance: 0, createdAt: "" }] } as unknown as Data;
    const e = {
      ...base, type: "inward", accountId: "a", amount: 100000, usesPaymentPanel: true,
      tpCheques: [{ id: "c1", chequeNo: "1", bank: "HBL", date: "2026-11-14", amount: 100000, settled: { kind: "deposit" as const, bankId: "mcb", status: "pending" as const } }],
    } as Entry;
    expect(chequeLines(d, [e])).toEqual([{ entry: e, lineId: "c1", field: "tpCheques", chequeNo: "1", bankLabel: "HBL → MCB", amount: 100000, incoming: true, state: "pending" }]);
  });

  it("if a settled cheque bounces, the party's balance is restored for just that amount", () => {
    const e = {
      ...base, type: "inward", accountId: "a", amount: 300000, usesPaymentPanel: true, cashAmount: 200000,
      tpCheques: [{ id: "c1", chequeNo: "1", bank: "HBL", date: "2026-11-14", amount: 100000, settled: { kind: "deposit" as const, bankId: "mcb", status: "bounced" as const } }],
    } as Entry;
    expect(signedForAccount(e)).toBe(-200000);
  });
});

describe("v1.7.0 multi-line fund engine (no UI uses this yet)", () => {
  it("a plain legacy voucher (no multi-line fields) is unaffected", () => {
    const e = { ...base, type: "inward", amount: 100000, method: "cash" } as Entry;
    expect(entryFunds(e)).toEqual([{ fund: "cash", delta: 100000, state: "cleared" }]);
  });

  it("several bank lines on one receive voucher all move in, cleared", () => {
    const e = { ...base, type: "inward", amount: 200000, bankLines: [{ id: "l1", bankId: "hbl", amount: 100000 }, { id: "l2", bankId: "mcb", amount: 100000 }] } as Entry;
    expect(entryFunds(e)).toEqual([
      { fund: "hbl", delta: 100000, state: "cleared" },
      { fund: "mcb", delta: 100000, state: "cleared" },
    ]);
  });

  it("deposited cheques on a receive voucher carry their own status", () => {
    const e = {
      ...base, type: "inward", amount: 150000,
      depositCheques: [
        { id: "c1", chequeNo: "1", bank: "Meezan", date: "2026-11-14", amount: 75000, depositBankId: "hbl", status: "pending" },
        { id: "c2", chequeNo: "2", bank: "UBL", date: "2026-11-14", amount: 75000, depositBankId: "hbl", status: "bounced" },
      ],
    } as Entry;
    expect(entryFunds(e)).toEqual([
      { fund: "hbl", delta: 75000, state: "pending" },
      { fund: "hbl", delta: 75000, state: "bounced" },
    ]);
    // Only the pending (not-yet-bounced) cheque counts; the bounced one drops out entirely.
    expect(cashFlow(e)).toBe(75000);
  });

  it("cash + a bank line + cheque lines can combine on one receive voucher (the Chenab Steel example)", () => {
    const e = {
      ...base, type: "inward", amount: 500000, cashAmount: 100000,
      bankLines: [{ id: "l1", bankId: "allied", amount: 100000 }],
      depositCheques: [
        { id: "c1", chequeNo: "1", bank: "Meezan", date: "2026-11-14", amount: 150000, depositBankId: "hbl", status: "pending" },
        { id: "c2", chequeNo: "2", bank: "UBL", date: "2026-11-14", amount: 150000, depositBankId: "mcb", status: "pending" },
      ],
    } as Entry;
    expect(entryFunds(e)).toEqual([
      { fund: "cash", delta: 100000, state: "cleared" },
      { fund: "allied", delta: 100000, state: "cleared" },
      { fund: "hbl", delta: 150000, state: "pending" },
      { fund: "mcb", delta: 150000, state: "pending" },
    ]);
    expect(cashFlow(e)).toBe(500000);
  });

  it("issued cheques on a pay voucher move out of our bank, independently markable", () => {
    const e = {
      ...base, type: "outward", amount: 100000,
      issuedCheques: [{ id: "c1", chequeNo: "9001", bankId: "hbl", date: "2026-11-14", amount: 100000, status: "cleared" }],
    } as Entry;
    expect(entryFunds(e)).toEqual([{ fund: "hbl", delta: -100000, state: "cleared" }]);
    expect(cashFlow(e)).toBe(-100000);
  });

  it("a new-panel voucher that only forwards cheques (no cash/bank/issued lines) has zero own-fund effect", () => {
    const e = { ...base, type: "outward", amount: 100000, usesPaymentPanel: true, forwardIds: ["c1"] } as Entry;
    expect(entryFunds(e)).toEqual([]);
    expect(cashFlow(e)).toBe(0);
  });

  it("keep-in-hand cheques (tpCheques) still never touch own funds, same as before", () => {
    const e = { ...base, type: "inward", amount: 100000, tpCheques: [{ id: "c1", chequeNo: "1", bank: "HBL", date: "2026-11-14", amount: 100000 }], tpAmount: 100000 } as Entry;
    expect(entryFunds(e)).toEqual([]);
  });
});
