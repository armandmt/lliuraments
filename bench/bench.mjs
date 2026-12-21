// Standalone model benchmark. Run from the repository root with:
//   node bench/bench.mjs
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SETTINGS_PATH = join(HERE, "..", "cli", "settings.env");
const LOCAL_ENV_PATH = join(HERE, "local.env");
const RESULTS_PATH = join(HERE, "results.json");

const REQUEST_TIMEOUT_MS = 180_000;
const TEMPERATURE = 0;
const MAX_TOKENS = 1500;

const SPEED_PROMPT =
  "Write a story of about 200 words about a lighthouse keeper.";

const ACCURACY_TESTS = [
  {
    name: "17x23",
    prompt: "What is 17 times 23? Answer with the number only.",
    check: (text) => text.includes("391"),
  },
  {
    name: "28 students",
    prompt:
      "A class has 28 students. Three quarters of them handed in the assignment, and 5 of those were late. How many handed it in on time? Answer with the number only.",
    check: (text) => text.includes("16"),
  },
  {
    name: "March 31",
    prompt:
      "If March 14 is a Friday, what day of the week is March 31 of the same year? Answer with the day only.",
    check: (text) => text.toLowerCase().includes("monday"),
  },
];

// Parse KEY=VALUE lines, ignoring blank lines and comments, and strip quotes.
function parseEnvFile(path) {
  const values = {};
  const content = readFileSync(path, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (value.length >= 2) {
      const first = value[0];
      const last = value[value.length - 1];
      if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
        value = value.slice(1, -1);
      }
    }
    values[key] = value;
  }
  return values;
}

function buildModels(settings) {
  if (!settings.OPENAI_API_KEY) {
    console.error(
      "Missing key: write your IETI key in cli/settings.env (OPENAI_API_KEY)",
    );
    process.exit(1);
  }

  const models = [
    {
      model: "active-model",
      url: settings.OPENAI_BASE_URL,
      apiKey: settings.OPENAI_API_KEY,
      where: "course server",
    },
    {
      model: "deepseek-flash",
      url: settings.OPENAI_BASE_URL,
      apiKey: settings.OPENAI_API_KEY,
      where: "course server",
    },
  ];

  if (existsSync(LOCAL_ENV_PATH)) {
    const local = parseEnvFile(LOCAL_ENV_PATH);
    models.push({
      model: local.LOCAL_MODEL ?? "",
      url: local.LOCAL_BASE_URL ?? "",
      apiKey: local.LOCAL_API_KEY ?? "",
      where: local.LOCAL_WHERE ?? "",
    });
  }

  return models;
}

function shortError(error) {
  if (error?.name === "TimeoutError" || error?.name === "AbortError") {
    return `timeout after ${REQUEST_TIMEOUT_MS / 1000}s`;
  }
  const cause = error?.cause;
  if (
    cause?.code === "ECONNREFUSED" ||
    error?.code === "ECONNREFUSED" ||
    /ECONNREFUSED|connection refused/i.test(String(error?.message ?? ""))
  ) {
    return "server not reachable";
  }
  const code = cause?.code ?? error?.code;
  if (code) return `network error (${code})`;
  return error?.message ? String(error.message).split("\n")[0].slice(0, 120) : "request failed";
}

async function askModel(entry, prompt) {
  const headers = { "Content-Type": "application/json" };
  if (entry.apiKey) {
    headers.Authorization = `Bearer ${entry.apiKey}`;
  }

  const body = {
    model: entry.model,
    messages: [{ role: "user", content: prompt }],
    temperature: TEMPERATURE,
    max_tokens: MAX_TOKENS,
    stream: false,
  };

  const started = performance.now();
  const response = await fetch(entry.url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await response.text();
  const elapsedSeconds = (performance.now() - started) / 1000;

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("invalid JSON response");
  }

  const message = data?.choices?.[0]?.message;
  if (!message) {
    throw new Error("missing response message");
  }

  const content = typeof message.content === "string" ? message.content : "";
  return { content, elapsedSeconds, usage: data.usage };
}

function stripThink(text) {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "");
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

async function runModel(entry) {
  const label = entry.model;
  const runs = [];
  let correct = 0;
  let error = null;

  try {
    for (let i = 0; i < 3; i += 1) {
      const result = await askModel(entry, SPEED_PROMPT);
      const tokens = result.usage?.completion_tokens;
      if (typeof tokens !== "number" || result.elapsedSeconds <= 0) {
        throw new Error("missing token usage");
      }
      const speed = tokens / result.elapsedSeconds;
      runs.push(round1(speed));
      process.stdout.write(
        `${label} | speed ${i + 1}/3 | ${round1(speed).toFixed(1)} tok/s\n`,
      );
    }

    for (let i = 0; i < ACCURACY_TESTS.length; i += 1) {
      const test = ACCURACY_TESTS[i];
      const result = await askModel(entry, test.prompt);
      const answer = stripThink(result.content);
      const ok = test.check(answer);
      if (ok) correct += 1;
      process.stdout.write(
        `${label} | accuracy ${i + 1}/${ACCURACY_TESTS.length} (${test.name}) | ${ok ? "correct" : "wrong"}\n`,
      );
    }
  } catch (err) {
    error = shortError(err);
    process.stdout.write(`${label} | failed | ${error}\n`);
  }

  const tokensPerSecond =
    error === null && runs.length > 0 ? round1(median(runs)) : null;

  return {
    model: entry.model,
    where: entry.where,
    tokensPerSecond,
    runs: error === null ? runs : [],
    correct: error === null ? correct : 0,
    total: ACCURACY_TESTS.length,
    error,
  };
}

function printTable(rows) {
  const headers = ["model", "where", "tokens per second", "correct", "error"];
  const lines = rows.map((row) => [
    row.model,
    row.where,
    row.tokensPerSecond === null ? "-" : row.tokensPerSecond.toFixed(1),
    `${row.correct}/${row.total}`,
    row.error ?? "",
  ]);

  const widths = headers.map((header, col) =>
    Math.max(header.length, ...lines.map((line) => String(line[col]).length)),
  );

  const formatRow = (cells) =>
    cells.map((cell, col) => String(cell).padEnd(widths[col])).join("  ");

  console.log("");
  console.log(formatRow(headers));
  console.log(widths.map((width) => "-".repeat(width)).join("  "));
  for (const line of lines) {
    console.log(formatRow(line));
  }
}

async function main() {
  const settings = parseEnvFile(SETTINGS_PATH);
  const models = buildModels(settings);
  const rows = [];

  for (const entry of models) {
    console.log(`Benchmarking ${entry.model} (${entry.where})...`);
    const row = await runModel(entry);
    rows.push(row);
  }

  writeFileSync(
    RESULTS_PATH,
    JSON.stringify(
      {
        date: new Date().toISOString(),
        models: rows,
      },
      null,
      2,
    ) + "\n",
  );

  printTable(rows);
  console.log(`\nResults saved to ${RESULTS_PATH}`);
}

await main();
