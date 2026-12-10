import { TOOL_DEFINITIONS } from "./tools.js";

/**
 * Send the conversation to the configured model and return its first message.
 * Environment variables are read inside the function because app.js loads
 * settings.env after this module has been imported.
 */
export async function callModel(messages) {
  const baseUrl = process.env.OPENAI_BASE_URL;
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL;
  const temperature = process.env.TEMPERATURE;
  const maxTokens = process.env.MAX_TOKENS;

  if (baseUrl === undefined || baseUrl === "") {
    throw new Error("OPENAI_BASE_URL is not set. Add it to cli/settings.env.");
  }

  if (model === undefined || model === "") {
    throw new Error("OPENAI_MODEL is not set. Add it to cli/settings.env.");
  }

  const headers = {
    "Content-Type": "application/json",
  };

  if (apiKey !== undefined && apiKey !== "") {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const body = {
    model,
    messages,
    tools: TOOL_DEFINITIONS,
    tool_choice: "auto",
    temperature: Number(temperature),
    max_tokens: Number(maxTokens),
  };

  console.log("REQUEST SENT TO MODEL");
  console.log(JSON.stringify(body, null, 2));

  const response = await fetch(baseUrl, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  const responseText = await response.text();

  if (!response.ok) {
    throw new Error(
      `Model request failed with status ${response.status}: ${responseText}`,
    );
  }

  const data = JSON.parse(responseText);
  const message = data.choices[0].message;

  console.log("MODEL RESPONSE");
  console.log(JSON.stringify(message, null, 2));
  console.log("FINISH REASON");
  console.log(JSON.stringify(data.choices[0].finish_reason, null, 2));

  return message;
}
