// Run from the repository root. Only load a trusted local baseline.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import ts from "typescript";
import { compile, moduleUrl } from "../tests/helpers/error-log-modules.mjs";

const file = "src/services/pedagogicalAssessment.ts";
const baseline = process.argv[2] ?? "074f227";
async function load(source) {
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = await import(moduleUrl(js.replace("../utils/wordCount.js",
    moduleUrl(compile("src/utils/wordCount.ts")))));
  return mod.createExcerptLookup ?? (answer => q => mod.findOriginalExcerpt(answer,q));
}
const before = await load(execFileSync("git", ["show", baseline + ":" + file], { encoding: "utf8" }));
const after = await load(readFileSync(file, "utf8"));
const answer = `Les deux documents présentent des points de vue différents sur les transports en commun.
Le premier souligne les avantages environnementaux du métro et la diminution des embouteillages.
Le second rappelle que les habitants des petites villes ont rarement accès à un service régulier.

À mon avis, il faudrait améliorer la fréquence des autobus avant de rendre le réseau gratuit.
Quand je travaillais à Montréal, je pouvais prendre le métro toutes les cinq minutes.
Depuis mon déménagement, le dernier autobus quitte le centre à dix-neuf heures.
Mes voisins doivent donc utiliser leur voiture même s’ils préfèrent les transports publics.

Je propose que la municipalité consulte les personnes qui travaillent le soir et le dimanche.
Elle pourrait ensuite tester quelques lignes supplémentaires pendant trois mois et mesurer leur fréquentation.
Si cette expérience est concluante, elle pourra étendre le service aux quartiers les plus éloignés.
Cette solution me paraît plus équitable pour les familles.`;
const words = answer.split(/\s+/);
const excerpts = words.flatMap((_,i) => i % 6 ? [] : [words.slice(i,i+3).join(" ")]).filter(q => answer.includes(q));
function median(fn, queries, rounds) {
  const samples = [];
  for (let sample = 0; sample < 8; sample++) {
    let hits = 0;
    const start = performance.now();
    for (let i = 0; i < rounds; i++) {
      const lookup = fn(answer);
      for (const q of queries) if (lookup(q)) hits++;
    }
    const elapsed = performance.now() - start;
    assert.equal(hits, rounds * queries.length);
    if (sample) samples.push(elapsed * 1000 / hits);
  }
  return samples.sort((a,b) => a-b)[3];
}
for (const [label, queries, rounds] of [
  ["literal", excerpts, 4000],
  ["mixed", excerpts.map((q,i) => i % 5 ? q : q.replace(" ","  ")), 40],
]) {
  for (const q of queries) assert.equal(after(answer)(q), before(answer)(q));
  const a = median(before, queries, 40), b = median(after, queries, rounds);
  console.log(label, words.length, "words,", queries.length, "quotes,", a.toFixed(3), "→", b.toFixed(3), "µs/lookup,", (a/b).toFixed(1)+"x");
}
