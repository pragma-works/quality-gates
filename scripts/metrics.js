// Metrics: a gate declares what it measures with a recommended number; a project may override it.
const PLACEHOLDER = /\{\{([a-z0-9-]+)\}\}/g;

export const recommendedValues = (gate) =>
  Object.fromEntries((gate.metrics || []).map((m) => [m.name, m.recommended]));

export const fill = (text, values) =>
  text.replace(PLACEHOLDER, (whole, name) => (name in values ? String(values[name]) : whole));

// Only numbers and listed words reach the shell, so a config file cannot inject a command.
const valid = (metric, v) =>
  typeof metric.recommended === "number" ? Number.isFinite(v) : (metric.allowed || []).includes(v);

export function metricErrors(gate) {
  const errors = [], names = new Set();
  for (const m of gate.metrics || []) {
    if (names.has(m.name)) errors.push(`metric "${m.name}" is declared twice`);
    names.add(m.name);
    if (!valid(m, m.recommended)) errors.push(`metric "${m.name}": a text value must be listed in allowed`);
  }
  for (const [, name] of (gate.command || "").matchAll(PLACEHOLDER))
    if (!names.has(name)) errors.push(`command uses {{${name}}} but no metric declares it`);
  return errors;
}

// gates is index.json's list; config is the parsed gates.config.yaml (or nothing).
export function resolveValues(gates, config, id) {
  const byId = new Map(gates.map((g) => [g.id, g]));
  const overrides = config?.gates || {};
  for (const [gateId, set] of Object.entries(overrides)) {
    const gate = byId.get(gateId);
    if (!gate) throw new Error(`gates.config.yaml: there is no gate "${gateId}"`);
    for (const [name, v] of Object.entries(set || {})) {
      const metric = (gate.metrics || []).find((m) => m.name === name);
      if (!metric) throw new Error(`gates.config.yaml: ${gateId} has no metric "${name}"`);
      if (!valid(metric, v))
        throw new Error(`gates.config.yaml: ${gateId}.${name} must be ${metric.allowed ? "one of " + metric.allowed.join(", ") : "a number"}`);
    }
  }
  const gate = byId.get(id);
  if (!gate) throw new Error(`there is no gate "${id}"`);
  return { gate, values: { ...recommendedValues(gate), ...overrides[id] }, overrides: overrides[id] || {} };
}
