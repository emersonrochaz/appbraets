// Testes do motor: node --test src/lib/blackjack/engine.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedActions, buildChallenge, DEFAULT_RULES, evaluate, parseRules, recommend, RANKS, type Rank } from "./engine.ts";

test("tabela mínima do PDF", () => {
  assert.equal(evaluate(["A", "A", "9"]).total, 21);
  const a6 = evaluate(["A", "6"]);
  assert.deepEqual([a6.total, a6.soft], [17, true]);
  assert.equal(a6.label, "17 mole");
  const a610 = evaluate(["A", "6", "10"]);
  assert.deepEqual([a610.total, a610.soft], [17, false]);
  const kq2 = evaluate(["K", "Q", "2"]);
  assert.deepEqual([kq2.total, kq2.bust], [22, true]);
  assert.equal(evaluate(["A", "K"]).blackjack, true);
});

test("A+K depois de dividir: 21 comum, salvo regra contrária", () => {
  assert.equal(evaluate(["A", "K"], { fromSplit: true }).blackjack, false);
  assert.equal(evaluate(["A", "K"], { fromSplit: true }, { ...DEFAULT_RULES, blackjackAfterSplit: true }).blackjack, true);
  assert.equal(evaluate(["A", "K", "Q"]).blackjack, false); // 3 cartas = 21 duro
});

test("ás vale 1 ou 11 sem passar de 21", () => {
  assert.equal(evaluate(["A", "A"]).total, 12);
  assert.equal(evaluate(["A", "A", "A", "A"]).total, 14);
  assert.equal(evaluate(["A", "5", "10"]).total, 16);
  assert.equal(evaluate(["A", "5", "10"]).soft, false);
  assert.equal(evaluate(["J", "Q"]).total, 20);
});

test("regras desligadas tiram as ações", () => {
  const off = { ...DEFAULT_RULES, splitAllowed: false, surrender: false, doubleOn: "10-11" as const };
  assert.deepEqual(allowedActions(["8", "8"], {}, off), ["H", "S"]);
  assert.ok(!allowedActions(["A", "6"], {}, off).includes("D")); // mole não dobra com 10-11
  assert.ok(allowedActions(["5", "6"], {}, off).includes("D"));
  assert.ok(!allowedActions(["5", "6"], { fromSplit: true, hands: 2 }, { ...DEFAULT_RULES, doubleAfterSplit: false }).includes("D"));
  assert.ok(!allowedActions(["8", "8"], { hands: 4 }, DEFAULT_RULES).includes("P")); // limite de mãos
  assert.deepEqual(allowedActions(["A", "5"], { fromSplit: true, splitAces: true, hands: 2 }, DEFAULT_RULES), ["S"]);
  assert.ok(allowedActions(["9", "7"], {}, { ...DEFAULT_RULES, surrender: true }).includes("R"));
  assert.ok(!allowedActions(["9", "7", "A"], {}, { ...DEFAULT_RULES, surrender: true }).includes("R"));
  assert.deepEqual(allowedActions(["K", "Q", "2"]), []);
});

test("estratégia básica: casos conhecidos", () => {
  const r = DEFAULT_RULES;
  assert.equal(recommend(["8", "8"], "10", {}, r), "P");
  assert.equal(recommend(["A", "A"], "6", {}, r), "P");
  assert.equal(recommend(["10", "K"], "6", {}, r), "S");
  assert.equal(recommend(["9", "2"], "10", {}, r), "D");
  assert.equal(recommend(["9", "2"], "A", {}, r), "H"); // S17
  assert.equal(recommend(["9", "2"], "A", {}, { ...r, dealerHitsSoft17: true }), "D");
  assert.equal(recommend(["10", "2"], "3", {}, r), "H");
  assert.equal(recommend(["10", "2"], "4", {}, r), "S");
  assert.equal(recommend(["10", "6"], "10", {}, r), "H"); // sem desistência
  assert.equal(recommend(["10", "6"], "10", {}, { ...r, surrender: true }), "R");
  assert.equal(recommend(["A", "7"], "2", {}, r), "S");
  assert.equal(recommend(["A", "7"], "6", {}, r), "D");
  assert.equal(recommend(["A", "7"], "9", {}, r), "H");
  assert.equal(recommend(["A", "7", "2"], "9", {}, r), "S"); // 20 mole
  assert.equal(recommend(["A", "2", "4"], "5", {}, r), "H"); // 17 mole com 3 cartas: não dobra → pede
  assert.equal(recommend(["9", "9"], "7", {}, r), "S");
  assert.equal(recommend(["5", "5"], "9", {}, r), "D");
  assert.equal(recommend(["8", "8"], "A", {}, r), "P");
  assert.equal(recommend(["8", "8"], "A", {}, { ...r, dealerHitsSoft17: true, surrender: true }), "R");
  assert.equal(recommend(["8", "8"], "6", {}, { ...r, splitAllowed: false }), "S"); // 16 duro
  assert.equal(recommend(["10", "K", "A"], "6", {}, r), null); // 21
});

test("toda recomendação é uma ação permitida", () => {
  const variants = [DEFAULT_RULES, parseRules({ dealerHitsSoft17: true, surrender: true, doubleAfterSplit: false, doubleOn: "9-11" })];
  for (const rules of variants)
    for (const a of RANKS)
      for (const b of RANKS)
        for (const d of RANKS)
          for (const ctx of [{}, { fromSplit: true, hands: 2 }]) {
            const rec = recommend([a, b] as Rank[], d, ctx, rules);
            const allowed = allowedActions([a, b] as Rank[], ctx, rules);
            if (rec) assert.ok(allowed.includes(rec), `${a}${b} x ${d}: ${rec} fora de ${allowed}`);
            else assert.equal(allowed.length, 0);
          }
});

test("desafios: tamanho, gabarito entre as opções, ids únicos", () => {
  let seed = 42;
  const rng = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  let n = 0;
  for (const kind of ["DAILY", "STRATEGY", "SIMULATOR"] as const) {
    for (let k = 0; k < 200; k++) {
      const { questions, answers } = buildChallenge(kind, DEFAULT_RULES, rng, () => `q${n++}`);
      assert.equal(questions.length, { DAILY: 5, STRATEGY: 10, SIMULATOR: 1 }[kind]);
      questions.forEach((q, i) => {
        assert.ok((q.options as string[]).includes(answers[i]), `${JSON.stringify(q)} sem ${answers[i]}`);
        assert.equal(new Set(q.options).size, q.options.length);
        assert.ok(!("answer" in q));
      });
    }
  }
});
