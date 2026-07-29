const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const defaults = {
  a: {
    salt: "experiment_checkout_v2",
    layout: "salt.dot.unit",
    trim: false,
    casing: "preserve",
    bytes: 8,
    endian: "big",
    modulus: 10000,
    variants: [
      { name: "Control", percent: 50 },
      { name: "Treatment", percent: 50 },
    ],
  },
  b: {
    salt: "experiment_checkout_v2",
    layout: "salt.dot.unit",
    trim: false,
    casing: "preserve",
    bytes: 8,
    endian: "big",
    modulus: 10000,
    variants: [
      { name: "Control", percent: 50 },
      { name: "Treatment", percent: 50 },
    ],
  },
};

let state = structuredClone(defaults);

const layoutLabels = {
  "salt.dot.unit": 'salt + "." + unitID',
  "unit.dot.salt": 'unitID + "." + salt',
  "salt.unit": "salt + unitID",
  "unit.salt": "unitID + salt",
};

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function field(label, control, hint = "", extraClass = "") {
  return `<label class="field ${extraClass}"><span>${label}</span>${control}${hint ? `<small>${hint}</small>` : ""}</label>`;
}

function renderConfig(system) {
  const config = state[system];
  const root = $(`.system-${system} .config-form`);
  const variants = config.variants
    .map(
      (variant, index) => `
        <div class="variant-row" data-index="${index}">
          ${field("Group name", `<input data-key="variant-name" value="${escapeHtml(variant.name)}" />`)}
          ${field("Allocation %", `<input data-key="variant-percent" type="number" min="0" max="100" step="0.01" value="${variant.percent}" />`)}
          <button class="remove" data-action="remove-variant" title="Remove group" aria-label="Remove ${escapeHtml(variant.name)}">×</button>
        </div>`,
    )
    .join("");

  root.innerHTML = `
    <div class="step-block">
      <div class="step-dot">01</div>
      <div class="step-content">
        <h4>Normalize the unit ID</h4>
        <div class="field-grid">
          ${field("Letter case", `<select data-key="casing">
            <option value="preserve" ${config.casing === "preserve" ? "selected" : ""}>Preserve case</option>
            <option value="lower" ${config.casing === "lower" ? "selected" : ""}>lowercase</option>
            <option value="upper" ${config.casing === "upper" ? "selected" : ""}>UPPERCASE</option>
          </select>`)}
          <div class="field">
            <span>Whitespace</span>
            <div class="check-row">
              <label class="check"><input data-key="trim" type="checkbox" ${config.trim ? "checked" : ""}><span>Trim ends</span></label>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="step-block">
      <div class="step-dot">02</div>
      <div class="step-content">
        <h4>Build the hash input</h4>
        <div class="field-grid">
          ${field("Entity salt", `<input data-key="salt" value="${escapeHtml(config.salt)}" spellcheck="false" />`, "Use the exact per-experiment or per-rule salt.", "wide")}
          ${field("String layout", `<select data-key="layout">${Object.entries(layoutLabels)
            .map(([value, label]) => `<option value="${value}" ${config.layout === value ? "selected" : ""}>${label}</option>`)
            .join("")}</select>`, "", "wide")}
        </div>
      </div>
    </div>
    <div class="step-block">
      <div class="step-dot">03</div>
      <div class="step-content">
        <h4>Convert SHA-256 digest to integer</h4>
        <div class="field-grid">
          ${field("Digest bytes", `<input data-key="bytes" type="number" min="1" max="32" step="1" value="${config.bytes}" />`, "Statsig-style uses the first 8.")}
          ${field("Byte order", `<select data-key="endian">
            <option value="big" ${config.endian === "big" ? "selected" : ""}>Big-endian</option>
            <option value="little" ${config.endian === "little" ? "selected" : ""}>Little-endian</option>
          </select>`)}
        </div>
      </div>
    </div>
    <div class="step-block">
      <div class="step-dot">04</div>
      <div class="step-content">
        <h4>Choose the bucket space</h4>
        ${field("Bucket count / modulus", `<input data-key="modulus" type="number" min="1" step="1" value="${config.modulus}" />`, "Statsig-style uses 10,000 buckets.")}
      </div>
    </div>
    <div class="step-block">
      <div class="step-dot">05</div>
      <div class="step-content">
        <h4>Map bucket to a variant</h4>
        <div class="variant-list">${variants}</div>
        <button class="add-variant" data-action="add-variant">+ Add group</button>
        <div class="allocation-total"></div>
      </div>
    </div>`;

  updateAllocationTotal(system);
}

function syncState(system) {
  const root = $(`.system-${system}`);
  const read = (key) => $(`[data-key="${key}"]`, root);
  const config = state[system];
  config.salt = read("salt").value;
  config.layout = read("layout").value;
  config.trim = read("trim").checked;
  config.casing = read("casing").value;
  config.bytes = Number(read("bytes").value);
  config.endian = read("endian").value;
  config.modulus = Number(read("modulus").value);
  config.variants = $$(".variant-row", root).map((row) => ({
    name: $('[data-key="variant-name"]', row).value,
    percent: Number($('[data-key="variant-percent"]', row).value),
  }));
}

function updateAllocationTotal(system) {
  syncState(system);
  const total = state[system].variants.reduce((sum, variant) => sum + variant.percent, 0);
  const element = $(`.system-${system} .allocation-total`);
  element.textContent = `TOTAL ALLOCATION: ${formatNumber(total, 2)}%`;
  element.classList.toggle("invalid", Math.abs(total - 100) > 1e-9);
}

function normalizeUnit(unitID, config) {
  let normalized = config.trim ? unitID.trim() : unitID;
  if (config.casing === "lower") normalized = normalized.toLowerCase();
  if (config.casing === "upper") normalized = normalized.toUpperCase();
  return normalized;
}

function buildInput(unitID, config) {
  switch (config.layout) {
    case "unit.dot.salt": return `${unitID}.${config.salt}`;
    case "salt.unit": return `${config.salt}${unitID}`;
    case "unit.salt": return `${unitID}${config.salt}`;
    default: return `${config.salt}.${unitID}`;
  }
}

async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

function bytesToInteger(bytes, byteCount, endian) {
  const selected = bytes.slice(0, byteCount);
  let integer = 0n;
  if (endian === "big") {
    for (const byte of selected) integer = (integer << 8n) | BigInt(byte);
  } else {
    for (let index = selected.length - 1; index >= 0; index--) {
      integer = (integer << 8n) | BigInt(selected[index]);
    }
  }
  return { integer, selected };
}

function mapVariant(bucket, modulus, variants) {
  let cumulative = 0;
  for (let index = 0; index < variants.length; index++) {
    const start = cumulative;
    cumulative += variants[index].percent;
    const endExclusive = index === variants.length - 1
      ? modulus
      : Math.floor((cumulative / 100) * modulus + 1e-10);
    if (bucket < endExclusive) {
      return { name: variants[index].name, start, startBucket: Math.floor((start / 100) * modulus + 1e-10), endExclusive };
    }
  }
  throw new Error("Variant allocations do not cover the selected bucket.");
}

function validate(config, label) {
  if (!config.salt) throw new Error(`${label}: salt cannot be empty.`);
  if (!Number.isInteger(config.bytes) || config.bytes < 1 || config.bytes > 32) {
    throw new Error(`${label}: digest byte count must be an integer from 1 to 32.`);
  }
  if (!Number.isSafeInteger(config.modulus) || config.modulus < 1) {
    throw new Error(`${label}: modulus must be a positive safe integer.`);
  }
  if (!config.variants.length) throw new Error(`${label}: add at least one variant.`);
  if (config.variants.some((variant) => !variant.name.trim() || !Number.isFinite(variant.percent) || variant.percent < 0)) {
    throw new Error(`${label}: each variant needs a name and a non-negative allocation.`);
  }
  const total = config.variants.reduce((sum, variant) => sum + variant.percent, 0);
  if (Math.abs(total - 100) > 1e-7) throw new Error(`${label}: variant allocations must total exactly 100%.`);
}

async function calculatePipeline(unitID, config) {
  const normalized = normalizeUnit(unitID, config);
  const input = buildInput(normalized, config);
  const digest = await sha256(input);
  const { integer, selected } = bytesToInteger(digest, config.bytes, config.endian);
  const bucket = Number(integer % BigInt(config.modulus));
  const variant = mapVariant(bucket, config.modulus, config.variants);
  return { normalized, input, digest, selected, integer, bucket, variant };
}

function hex(bytes) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function formatNumber(value, decimals = 0) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: decimals }).format(value);
}

function renderValue(value) {
  return escapeHtml(String(value));
}

function traceRow(number, label, a, b) {
  const same = String(a) === String(b);
  return `
    <div class="trace-row">
      <div class="trace-label"><span>${number}</span><strong>${label}</strong></div>
      <div class="trace-value"><small>SYSTEM A</small><code>${renderValue(a)}</code></div>
      <div class="trace-compare ${same ? "same" : "diff"}" title="${same ? "Values match" : "Values differ"}">${same ? "=" : "≠"}</div>
      <div class="trace-value"><small>SYSTEM B</small><code>${renderValue(b)}</code></div>
    </div>`;
}

function renderResults(a, b) {
  const assignmentMatches = a.variant.name === b.variant.name;
  const exactMatch =
    a.input === b.input &&
    hex(a.digest) === hex(b.digest) &&
    a.integer === b.integer &&
    a.bucket === b.bucket &&
    assignmentMatches;

  $("#match-badge").className = `match-badge ${exactMatch ? "match" : "mismatch"}`;
  $("#match-badge").textContent = exactMatch ? "✓ Pipelines match" : "✕ Pipelines diverge";

  $("#trace").innerHTML =
    traceRow("01", "Hash function", "SHA-256", "SHA-256") +
    traceRow("02", "Normalized unit ID", a.normalized, b.normalized) +
    traceRow("03", "UTF-8 hash input", `"${a.input}"`, `"${b.input}"`) +
    traceRow("04", "SHA-256 digest", hex(a.digest), hex(b.digest)) +
    traceRow(
      "05",
      "Digest → integer",
      `0x${hex(a.selected)} → ${a.integer}`,
      `0x${hex(b.selected)} → ${b.integer}`,
    ) +
    traceRow("06", "Modulo bucket", a.bucket, b.bucket) +
    traceRow("07", "Variant", a.variant.name, b.variant.name);

  $("#assignment-summary").innerHTML = [
    ["A", a],
    ["B", b],
  ].map(([label, result]) => `
    <div class="assignment">
      <div><small>SYSTEM ${label} ASSIGNMENT</small><h3>${renderValue(result.variant.name)}</h3></div>
      <div class="bucket-number">#${formatNumber(result.bucket)}</div>
      <div class="range-note">RANGE ${formatNumber(result.variant.startBucket)}–${formatNumber(result.variant.endExclusive - 1)} / ${label === "A" ? formatNumber(state.a.modulus) : formatNumber(state.b.modulus)} BUCKETS</div>
    </div>`).join("");
}

async function runCalculation(scroll = false) {
  const results = $("#results");
  try {
    syncState("a");
    syncState("b");
    updateAllocationTotal("a");
    updateAllocationTotal("b");
    validate(state.a, "System A");
    validate(state.b, "System B");
    const unitID = $("#unit-id").value;
    const [a, b] = await Promise.all([
      calculatePipeline(unitID, state.a),
      calculatePipeline(unitID, state.b),
    ]);
    renderResults(a, b);
  } catch (error) {
    $("#trace").innerHTML = `<div class="error-box">${renderValue(error.message)}</div>`;
    $("#assignment-summary").innerHTML = "";
    $("#match-badge").className = "match-badge mismatch";
    $("#match-badge").textContent = "Check configuration";
  }
  results.classList.add("visible");
  if (scroll) results.scrollIntoView({ behavior: "smooth", block: "start" });
}

for (const system of ["a", "b"]) {
  renderConfig(system);
  const root = $(`.system-${system}`);
  root.addEventListener("input", () => updateAllocationTotal(system));
  root.addEventListener("click", (event) => {
    const action = event.target.dataset.action;
    if (!action) return;
    event.preventDefault();
    syncState(system);
    if (action === "add-variant") state[system].variants.push({ name: `Variant ${state[system].variants.length + 1}`, percent: 0 });
    if (action === "remove-variant") {
      const index = Number(event.target.closest(".variant-row").dataset.index);
      state[system].variants.splice(index, 1);
    }
    renderConfig(system);
  });
}

$("#calculate").addEventListener("click", () => runCalculation(true));
$("#calculate-top").addEventListener("click", () => runCalculation(true));

$("#copy-config").addEventListener("click", () => {
  syncState("a");
  state.b = structuredClone(state.a);
  renderConfig("b");
  runCalculation(false);
});

$("#load-mismatch").addEventListener("click", () => {
  state = structuredClone(defaults);
  state.b.layout = "unit.salt";
  state.b.casing = "lower";
  state.b.bytes = 16;
  state.b.endian = "little";
  state.b.modulus = 1000;
  renderConfig("a");
  renderConfig("b");
  $("#unit-id").value = " User123 ";
  runCalculation(false);
  document.querySelector(".comparison-heading").scrollIntoView({ behavior: "smooth" });
});

runCalculation(false);
