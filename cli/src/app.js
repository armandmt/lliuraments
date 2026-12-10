import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { callModel } from "./llm.js";
import { TOOLS } from "./tools.js";

// Read cli/settings.env relative to this file, never the current directory.
const settingsPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "settings.env",
);

const SYSTEM_MESSAGE = {
  role: "system",
  content:
    "You are an assistant for a teacher using a command-line tool about assignment deliveries. The user may write in Catalan, Spanish, or English. Always answer in the same language as the user. You cannot access the data directly. You can only request the available functions. Use function calling when you need information about students, their deliveries or their pending assignments. Never invent data.",
};

const MAX_MODEL_CALLS = 5;

/**
 * Load VARIABLE=value pairs from settings.env into process.env.
 * Blank lines and lines starting with # are ignored, and surrounding
 * double or single quotes are removed from each value.
 */
export function loadEnvSettings() {
  const contents = readFileSync(settingsPath, "utf8");

  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#")) {
      continue;
    }

    const separator = line.indexOf("=");
    if (separator === -1) {
      continue;
    }

    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();

    const isQuoted =
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"));
    if (isQuoted && value.length >= 2) {
      value = value.slice(1, -1);
    }

    if (key !== "") {
      process.env[key] = value;
    }
  }
}

loadEnvSettings();

const userInput = process.argv.slice(2).join(" ").trim();

if (userInput === "") {
  console.log('Usage: npm start -- "question"');
  process.exit(0);
}

console.log("Lliuraments CLI");
console.log("USER MESSAGE");
console.log(userInput);

const messages = [SYSTEM_MESSAGE, { role: "user", content: userInput }];

for (let modelCalls = 0; modelCalls < MAX_MODEL_CALLS; modelCalls += 1) {
  const message = await callModel(messages);

  if (Array.isArray(message.tool_calls) && message.tool_calls.length > 0) {
    messages.push(message);

    for (const toolCall of message.tool_calls) {
      const name = toolCall.function.name;
      const rawArguments = toolCall.function.arguments;

      console.log("TOOL CALL DETECTED");
      console.log(JSON.stringify({ name, arguments: rawArguments }, null, 2));

      let args;
      let parseFailed = false;
      try {
        args = JSON.parse(rawArguments);
      } catch {
        parseFailed = true;
      }

      let result;
      if (parseFailed) {
        result = { error: "invalid JSON arguments" };
      } else if (!Object.hasOwn(TOOLS, name)) {
        result = { error: "unknown function" };
      } else {
        result = await TOOLS[name](args);
      }

      console.log("FUNCTION EXECUTED");
      console.log(JSON.stringify({ name, result }, null, 2));

      const toolMessage = {
        role: "tool",
        tool_call_id: toolCall.id,
        content: JSON.stringify(result),
      };
      messages.push(toolMessage);

      console.log("TOOL RESULT SENT BACK TO MODEL");
      console.log(JSON.stringify(toolMessage, null, 2));
    }

    continue;
  }

  if (message.content === undefined || message.content === null || message.content === "") {
    console.log(
      "EMPTY MODEL RESPONSE: no text and no tool calls. If FINISH REASON is length, raise MAX_TOKENS.",
    );
    process.exit(1);
  }

  console.log("FINAL MODEL RESPONSE");
  console.log(message.content);
  process.exit(0);
}

console.log(
  `ERROR: reached the maximum of ${MAX_MODEL_CALLS} model calls without a final answer.`,
);
process.exit(1);
