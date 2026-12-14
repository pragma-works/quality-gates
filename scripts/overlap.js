#!/usr/bin/env node
// Finds gates that already cover what a new gate checks. It proposes; a maintainer decides. It never rejects.
//   npm run overlap -- path/to/gate.yaml [--mark duplicateOf|variantOf|partOf] [--target id]
//   npm run overlap -- --all                      library-wide report: closest pairs and spectrum
//   npm run overlap -- --eval test/overlap-cases.json
// Matching is word-based (TF-IDF) by default. If @huggingface/transformers is installed
// (npm i --no-save @huggingface/transformers) it matches by meaning, which did better on the test cases.
// EMBEDDINGS_MODULE points to an existing install; OVERLAP_OFFLINE=1 forbids downloading the model;
// OVERLAP_METHOD=words forces word matching.
import { readFileSync, appendFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath, pathToFileURL } from "url";
import yaml from "js-yaml";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const gates = JSON.parse(readFileSync(join(ROOT, "index.json"), "utf8")).gates;
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i < 0 ? null : args[i + 1]; };

const STOP = new Set("the a an and or of to in on for is are be by with that this it its as at from not no any every all each when which must should can may if then than into out before after without use used using run runs check checks gate gates command exits code pass passes file files project".split(" "));
const toks = (s) => (String(s).toLowerCase().match(/[a-z][a-z0-9]+/g) || [])
  .filter((w) => !STOP.has(w) && w.length > 2)
  .map((w) => w.replace(/ies$/, "y").replace(/(ing|ed|es|s)$/, ""));
const text = (g) => [(g.id || "").replace(/-/g, " "), g.title, g.title, g.description, g.passCriterion, g.check].join(" ");

async function semantic(texts) {
  const mod = process.env.EMBEDDINGS_MODULE;
  const { pipeline, env } = await import(mod ? pathToFileURL(mod).href : "@huggingface/transformers");
  if (process.env.OVERLAP_OFFLINE) env.allowRemoteModels = false;
  const embed = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", { dtype: "q8" });
  const out = [];
  for (const t of texts) out.push(Array.from((await embed(t, { pooling: "mean", normalize: true })).data));
  return out;
}

function lexical(texts) {
  const docs = texts.map(toks);
  const df = new Map();
  docs.slice(0, gates.length).forEach((d) => new Set(d).forEach((t) => df.set(t, (df.get(t) || 0) + 1)));
  const vecs = docs.map((d) => {
    const tf = new Map();
    d.forEach((t) => tf.set(t, (tf.get(t) || 0) + 1));
    const v = new Map();
    let n = 0;
    for (const [t, c] of tf) { const w = (1 + Math.log(c)) * Math.log(gates.length / (df.get(t) || 1)); v.set(t, w); n += w * w; }
    n = Math.sqrt(n) || 1;
    for (const [t, w] of v) v.set(t, w / n);
    return v;
  });
  const terms = [...new Set(docs.flat())];
  return vecs.map((v) => terms.map((t) => v.get(t) || 0));
}

const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

// Library texts first, then the queries, so both get vectors in the same space.
async function vectors(queries) {
  const texts = [...gates.map((g) => (method === "meaning" ? `${g.title}. ${g.description ?? ""} ${g.passCriterion ?? ""}` : text(g))), ...queries];
  const v = method === "meaning" ? await semantic(texts) : lexical(texts);
  return { lib: v.slice(0, gates.length), q: v.slice(gates.length) };
}

let method = "words";
if (process.env.OVERLAP_METHOD !== "words") {
  try {
    const mod = process.env.EMBEDDINGS_MODULE;
    await import(mod ? pathToFileURL(mod).href : "@huggingface/transformers");
    method = "meaning";
  } catch { /* optional dependency not installed */ }
}
// Bands read off test/overlap-cases.json and the library itself. They order the review; they decide nothing.
const BANDS = method === "meaning" ? { covered: 0.65, related: 0.45 } : { covered: 0.45, related: 0.25 };
const band = (s) => (s >= BANDS.covered ? "probably already covered" : s >= BANDS.related ? "related: consider integrating" : "looks new");
const nearest = (vec, lib, skip) => lib.map((v, i) => ({ g: gates[i], s: dot(vec, v) }))
  .filter((x) => x.g.id !== skip).sort((a, b) => b.s - a.s);

// Eigenvalues of the gate-by-gate similarity matrix (Jacobi rotations).
function eigenvalues(vecs) {
  const n = vecs.length;
  const A = vecs.map((a) => vecs.map((b) => dot(a, b)));
  for (let sweep = 0; sweep < 30; sweep++) for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
    if (Math.abs(A[p][q]) < 1e-9) continue;
    const th = (A[q][q] - A[p][p]) / (2 * A[p][q]);
    const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
    const c = 1 / Math.sqrt(t * t + 1), s = t * c;
    for (let k = 0; k < n; k++) { const x = A[k][p], y = A[k][q]; A[k][p] = c * x - s * y; A[k][q] = s * x + c * y; }
    for (let k = 0; k < n; k++) { const x = A[p][k], y = A[q][k]; A[p][k] = c * x - s * y; A[q][k] = s * x + c * y; }
  }
  return A.map((r, i) => r[i]).sort((a, b) => b - a);
}

console.log(`matching by ${method}\n`);
if (args.includes("--all")) {
  const { lib } = await vectors([]);
  const pairs = [];
  for (let i = 0; i < gates.length; i++) for (let j = i + 1; j < gates.length; j++) pairs.push({ a: gates[i], b: gates[j], s: dot(lib[i], lib[j]) });
  pairs.sort((x, y) => y.s - x.s);
  console.log("Closest pairs (declared relations are marked):");
  for (const p of pairs.slice(0, 20)) {
    const rel = p.a.relation?.target === p.b.id ? p.a.relation.type : p.b.relation?.target === p.a.id ? p.b.relation.type
      : p.a.concern && p.a.concern === p.b.concern ? "same concern" : "";
    console.log(`  ${p.s.toFixed(2)}  ${p.a.id} | ${p.b.id}${rel ? "  [" + rel + "]" : ""}`);
  }
  // Centre first: meaning vectors share a large common direction that would otherwise dominate the spectrum.
  const mean = lib[0].map((_, k) => lib.reduce((a, v) => a + v[k], 0) / lib.length);
  const ev = eigenvalues(lib.map((v) => v.map((x, k) => x - mean[k])));
  const sum = ev.reduce((a, b) => a + b, 0), sq = ev.reduce((a, b) => a + b * b, 0);
  console.log(`\nTop eigenvalues: ${ev.slice(0, 8).map((x) => x.toFixed(1)).join(" ")}`);
  console.log(`Effective rank: ${(sum * sum / sq).toFixed(1)} of ${gates.length} (a diagnostic of how many independent directions there are; compare only runs of the same method)`);
} else if (flag("--eval")) {
  const cases = JSON.parse(readFileSync(flag("--eval"), "utf8"));
  const { lib, q } = await vectors(cases.map((c) => c.t));
  const r = cases.map((c, i) => {
    const near = nearest(q[i], lib);
    return { want: c.d, score: near[0].s, rank: c.d ? near.findIndex((x) => x.g.id === c.d) + 1 : null, got: near[0].g.id };
  });
  const pos = r.filter((x) => x.want), neg = r.filter((x) => !x.want);
  let wins = 0;
  for (const p of pos) for (const n of neg) wins += p.score > n.score ? 1 : p.score === n.score ? 0.5 : 0;
  const range = (l) => `${Math.min(...l.map((x) => x.score)).toFixed(2)} to ${Math.max(...l.map((x) => x.score)).toFixed(2)}`;
  console.log(`covered cases: right gate first ${pos.filter((x) => x.rank === 1).length}/${pos.length}, in top 3 ${pos.filter((x) => x.rank <= 3).length}/${pos.length}`);
  console.log(`best-match score: covered ${range(pos)}; new ${range(neg)}; separation (AUC) ${(wins / (pos.length * neg.length)).toFixed(2)}`);
  for (const x of pos.filter((p) => p.rank > 1)) console.log(`  missed ${x.want} (rank ${x.rank}), first was ${x.got}`);
} else {
  const file = args.find((a) => a.endsWith(".yaml"));
  if (!file) { console.error("usage: npm run overlap -- path/to/gate.yaml | --all | --eval cases.json"); process.exit(2); }
  const g = yaml.load(readFileSync(file, "utf8"));
  const { lib, q } = await vectors([method === "meaning" ? `${g.title}. ${g.description ?? ""} ${g.passCriterion ?? ""}` : text(g)]);
  const top = nearest(q[0], lib, g.id).slice(0, 3);
  console.log(`${g.id}: ${band(top[0].s)}\n`);
  for (const x of top) console.log(`  ${x.s.toFixed(2)}  ${x.g.id}  [${x.g.gsProperty}, ${[x.g.hook].flat().join("+")}]  ${x.g.title}${x.g.concern ? "  (concern: " + x.g.concern + ")" : ""}`);
  const best = gates.find((x) => x.id === flag("--target")) || top[0].g;
  console.log(`\nCompare with ${best.id} before sending:\n  theirs: ${String(best.passCriterion).trim()}\n  yours:  ${String(g.passCriterion).trim()}`);
  console.log(`\nPick one and add it to your gate, or say in the pull request why none applies:
  relation: { type: duplicateOf, target: ${best.id} }   # same check: send it so the maintainers can close or merge it
  relation: { type: variantOf, target: ${best.id} }     # same concern, other tool or threshold
  relation: { type: partOf, target: ${best.id} }        # a piece of a broader gate`);
  const mark = flag("--mark");
  if (mark) {
    if (!["duplicateOf", "variantOf", "partOf"].includes(mark)) { console.error("--mark must be duplicateOf, variantOf or partOf"); process.exit(2); }
    if (g.relation) { console.error(`${file} already declares a relation`); process.exit(2); }
    appendFileSync(file, `relation:\n  type: ${mark}\n  target: ${best.id}\n`);
    console.log(`\nadded to ${file}: ${mark} ${best.id}`);
  }
}
