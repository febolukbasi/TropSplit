// Run with: node tests/core.test.js
const assert = require("assert");
const C = require("../core.js");
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok -", name); };

t("decimals", () => { assert.equal(C.decimals("EUR"), 2); assert.equal(C.decimals("JPY"), 0); assert.equal(C.decimals("XXX?"), 2); });
t("parseAmount", () => {
  assert.equal(C.parseAmount("12,50"), 12.5); assert.equal(C.parseAmount("1.234,56"), 1234.56);
  assert.equal(C.parseAmount("1,234.56"), 1234.56); assert.equal(C.parseAmount(" 7 "), 7);
  assert.ok(isNaN(C.parseAmount("abc"))); assert.ok(isNaN(C.parseAmount(""))); assert.ok(isNaN(C.parseAmount("1.2.3")));
});
t("toMinor float edge", () => { assert.equal(C.toMinor(1.005, "EUR"), 101); assert.equal(C.toMinor(0.1 + 0.2, "EUR"), 30); assert.equal(C.toMinor(1234.5, "JPY"), 1235); });
t("splitMinor sums exactly", () => {
  assert.deepEqual(C.splitMinor(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(C.splitMinor(1000, [1, 1, 2]), [250, 250, 500]);
  assert.deepEqual(C.splitMinor(0, [1, 1]), [0, 0]);
});
const g0 = (expenses) => ({ currency: "EUR", members: [{ id: "a" }, { id: "b" }, { id: "c" }], expenses });
t("equal split 3 ways, 100 EUR", () => {
  const g = g0([{ id: 1, amount: 100, currency: "EUR", rate: 1, paidBy: "a", split: { mode: "equal", members: ["a", "b", "c"] } }]);
  const b = C.balances(g);
  assert.equal(b.spent, 10000);
  assert.equal(b.byMember.a.net, 10000 - 3334);
  assert.equal(b.byMember.a.net + b.byMember.b.net + b.byMember.c.net, 0);
  const p = C.settle(C.netsOf(g));
  assert.equal(p.length, 2); assert.ok(p.every((x) => x.to === "a"));
});
t("foreign currency + shares", () => {
  const g = g0([{ id: 1, amount: 96, currency: "USD", rate: 0.86, paidBy: "a", split: { mode: "shares", weights: { a: 1, b: 1, c: 2 } } }]);
  const { total, shares } = C.expenseShares(g.expenses[0], "EUR");
  assert.equal(total, 8256); assert.deepEqual(shares, { a: 2064, b: 2064, c: 4128 });
});
t("exact split + gap", () => {
  assert.equal(C.exactGap(41.2, "EUR", { a: 10.3, b: 10.3, c: 10.3, d: 10.3 }), 0);
  assert.equal(C.exactGap(10, "EUR", { a: 3 }), 700);
  const { shares } = C.expenseShares({ amount: 30, currency: "GBP", rate: 1.17, split: { mode: "exact", exact: { a: 10, b: 20 } } }, "EUR");
  assert.equal(shares.a + shares.b, 3510); assert.equal(shares.a, 1170);
});
t("transfer settles a debt", () => {
  const g = g0([
    { id: 1, amount: 90, currency: "EUR", rate: 1, paidBy: "a", split: { mode: "equal", members: ["a", "b", "c"] } },
    { id: 2, kind: "transfer", amount: 30, currency: "EUR", rate: 1, paidBy: "b", split: { mode: "equal", members: ["a"] } },
  ]);
  const b = C.balances(g);
  assert.equal(b.spent, 9000); assert.equal(b.byMember.b.net, 0); assert.equal(b.byMember.b.paid, 0);
  assert.deepEqual(C.settle(C.netsOf(g)), [{ from: "c", to: "a", amount: 3000 }]);
});
t("JPY settle currency", () => {
  const g = { currency: "JPY", members: [{ id: "a" }, { id: "b" }], expenses: [{ id: 1, amount: 10, currency: "EUR", rate: 162.37, paidBy: "a", split: { mode: "equal", members: ["a", "b"] } }] };
  assert.equal(C.balances(g).spent, 1624);
  assert.deepEqual(C.settle(C.netsOf(g)), [{ from: "b", to: "a", amount: 812 }]);
});
t("random groups: nets sum to 0, settling zeroes everyone, ≤ n−1 payments", () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 2000; k++) {
    const ids = Array.from({ length: 2 + Math.floor(rnd() * 8) }, (_, i) => "m" + i);
    const exps = Array.from({ length: Math.floor(rnd() * 15) }, (_, i) => {
      const mode = ["equal", "shares", "exact"][Math.floor(rnd() * 3)];
      const sub = ids.filter(() => rnd() < 0.7); if (!sub.length) sub.push(ids[0]);
      const amount = Math.round(rnd() * 50000) / 100 + 0.01;
      const split = mode === "equal" ? { mode, members: sub } : mode === "shares" ? { mode, weights: Object.fromEntries(sub.map((id) => [id, 1 + Math.floor(rnd() * 3)])) }
        : { mode, exact: Object.fromEntries(C.splitMinor(Math.round(amount * 100), sub.map(() => rnd() + 0.1)).map((v, j) => [sub[j], v / 100])) };
      const foreign = rnd() < 0.3;
      return { id: i, amount, currency: foreign ? "USD" : "EUR", rate: foreign ? 0.8 + rnd() / 5 : 1, paidBy: ids[Math.floor(rnd() * ids.length)], split, kind: rnd() < 0.1 ? "transfer" : "expense" };
    }).map((e) => (e.kind === "transfer" ? { ...e, split: { mode: "equal", members: [ids.find((x) => x !== e.paidBy)] } } : e));
    const g = { currency: "EUR", members: ids.map((id) => ({ id })), expenses: exps };
    const nets = C.netsOf(g);
    assert.equal(Object.values(nets).reduce((a, b) => a + b, 0), 0);
    exps.forEach((e) => { const { total, shares } = C.expenseShares(e, "EUR"); assert.equal(Object.values(shares).reduce((a, b) => a + b, 0), total); });
    const pays = C.settle(nets);
    assert.ok(pays.length <= ids.length - 1);
    pays.forEach((p) => { assert.ok(p.amount > 0 && Number.isInteger(p.amount)); nets[p.from] += p.amount; nets[p.to] -= p.amount; });
    assert.ok(Object.values(nets).every((v) => v === 0));
  }
});
console.log(`\n${n} tests passed`);
