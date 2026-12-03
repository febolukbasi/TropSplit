/* ==========================================================
   TropSplit — calculation core (no DOM; also runs in Node for tests)
   All money is handled in integer minor units (cents) of the
   group's settle currency, so totals always add up exactly.
   ========================================================== */
(function (root) {
  "use strict";

  const decCache = {};
  /** Number of decimals a currency uses (EUR 2, JPY 0, …). */
  function decimals(code) {
    code = String(code || "").toUpperCase();
    if (code in decCache) return decCache[code];
    let d = 2;
    try {
      d = new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits;
    } catch (e) { d = 2; }
    return (decCache[code] = d);
  }

  /** Parse user input like "12,50" or "1 234.5" into a number (NaN if invalid). */
  function parseAmount(v) {
    if (typeof v === "number") return v;
    let s = String(v == null ? "" : v).trim().replace(/\s|'/g, "");
    if (!s) return NaN;
    // "1.234,56" → 1234.56 ; "1,234.56" → 1234.56 ; "12,5" → 12.5
    if (s.includes(",") && s.includes(".")) {
      s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
    } else if (s.includes(",")) {
      s = s.replace(",", ".");
    }
    if (!/^-?\d*\.?\d+$|^-?\d+\.$/.test(s)) return NaN;
    return Number(s);
  }

  const toMinor = (amount, code) => Math.round(Number(amount) * Math.pow(10, decimals(code)) + 1e-9 * Math.sign(Number(amount)));
  const fromMinor = (minor, code) => minor / Math.pow(10, decimals(code));

  /**
   * Split `total` (integer) over `weights` so the parts are integers that
   * add up to exactly `total` (largest-remainder method). Ties go to the
   * earlier entries, so the result is stable.
   */
  function splitMinor(total, weights) {
    const n = weights.length;
    if (!n) return [];
    const sumW = weights.reduce((a, b) => a + b, 0);
    if (sumW <= 0) return weights.map(() => 0);
    const raw = weights.map((w) => (total * w) / sumW);
    const parts = raw.map((r) => Math.floor(r));
    let left = total - parts.reduce((a, b) => a + b, 0);
    const order = raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((a, b) => b.f - a.f || a.i - b.i);
    for (let k = 0; left > 0; k = (k + 1) % n, left--) parts[order[k].i]++;
    return parts;
  }

  /** Total of an expense in the group's settle currency, in minor units. */
  function convertedMinor(exp, settleCur) {
    const rate = exp.currency === settleCur ? 1 : Number(exp.rate) || 0;
    return toMinor(Number(exp.amount) * rate, settleCur);
  }

  /**
   * Who carries how much of one expense, in settle-currency minor units.
   * Returns { total, shares: {memberId: minor} }.
   * split.mode: "equal" (split.members), "shares" (split.weights {id:n}),
   *             "exact" (split.exact {id: amount in the expense currency}).
   * A transfer (kind "transfer") is paid by `paidBy` to the single member in split.members.
   */
  function expenseShares(exp, settleCur) {
    const total = convertedMinor(exp, settleCur);
    const sp = exp.split || { mode: "equal", members: [] };
    let ids = [], weights = [];
    if (sp.mode === "shares") {
      ids = Object.keys(sp.weights || {}).filter((id) => Number(sp.weights[id]) > 0);
      weights = ids.map((id) => Number(sp.weights[id]));
    } else if (sp.mode === "exact") {
      ids = Object.keys(sp.exact || {}).filter((id) => Number(sp.exact[id]) > 0);
      weights = ids.map((id) => toMinor(sp.exact[id], exp.currency));
    } else {
      ids = (sp.members || []).slice();
      weights = ids.map(() => 1);
    }
    const parts = splitMinor(total, weights);
    const shares = {};
    ids.forEach((id, i) => { shares[id] = (shares[id] || 0) + parts[i]; });
    return { total, shares };
  }

  /** For an "exact" split: difference between the entered parts and the total, in the expense currency's minor units (0 = OK). */
  function exactGap(amount, currency, exact) {
    const sum = Object.values(exact || {}).reduce((s, v) => s + toMinor(Number(v) || 0, currency), 0);
    return toMinor(amount, currency) - sum;
  }

  /**
   * Balances for a group.
   * Returns { byMember: {id: {paid, owed, net}}, spent } in minor units.
   * paid/owed count real expenses only; net also includes transfers.
   * net > 0 → the member should get money back.
   */
  function balances(group) {
    const cur = group.currency;
    const byMember = {};
    group.members.forEach((m) => { byMember[m.id] = { paid: 0, owed: 0, net: 0 }; });
    const ensure = (id) => byMember[id] || (byMember[id] = { paid: 0, owed: 0, net: 0 });
    let spent = 0;
    (group.expenses || []).forEach((exp) => {
      const { total, shares } = expenseShares(exp, cur);
      const transfer = exp.kind === "transfer";
      if (!transfer) { spent += total; ensure(exp.paidBy).paid += total; }
      ensure(exp.paidBy).net += total;
      Object.keys(shares).forEach((id) => {
        ensure(id).net -= shares[id];
        if (!transfer) ensure(id).owed += shares[id];
      });
    });
    return { byMember, spent };
  }

  /**
   * Turn net balances into a short list of payments.
   * Greedy: the biggest debtor pays the biggest creditor, repeated.
   * Gives at most (people − 1) payments. Returns [{from, to, amount}] in minor units.
   */
  function settle(nets) {
    const debt = [], cred = [];
    Object.keys(nets).forEach((id) => {
      if (nets[id] < 0) debt.push({ id, v: -nets[id] });
      else if (nets[id] > 0) cred.push({ id, v: nets[id] });
    });
    const byV = (a, b) => b.v - a.v || (a.id < b.id ? -1 : 1);
    const out = [];
    debt.sort(byV); cred.sort(byV);
    while (debt.length && cred.length) {
      const d = debt[0], c = cred[0];
      const a = Math.min(d.v, c.v);
      out.push({ from: d.id, to: c.id, amount: a });
      d.v -= a; c.v -= a;
      if (!d.v) debt.shift();
      if (!c.v) cred.shift();
      debt.sort(byV); cred.sort(byV);
    }
    return out;
  }

  function netsOf(group) {
    const b = balances(group).byMember, n = {};
    Object.keys(b).forEach((id) => { n[id] = b[id].net; });
    return n;
  }

  const api = { decimals, parseAmount, toMinor, fromMinor, splitMinor, convertedMinor, expenseShares, exactGap, balances, settle, netsOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TropCore = api;
})(typeof window !== "undefined" ? window : globalThis);
