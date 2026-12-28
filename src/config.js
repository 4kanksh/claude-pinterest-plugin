import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const envFile = fileURLToPath(new URL("../.env", import.meta.url));

/** Reads settings. Real environment variables win over the .env file. */
export function loadConfig({ useEnvFile = true } = {}) {
  // Plugin settings left blank arrive empty or as an unfilled "${...}": treat both as not set.
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith("PINTEREST_") && (value === "" || value.startsWith("${"))) delete process.env[key];
  }
  if (useEnvFile && existsSync(envFile)) process.loadEnvFile(envFile);
  const env = process.env;
  const sandbox = (env.PINTEREST_ENV ?? "production").toLowerCase() === "sandbox";
  const home = env.PINTEREST_MCP_HOME || join(homedir(), ".pinterest-mcp");
  return {
    sandbox,
    apiBase: sandbox ? "https://api-sandbox.pinterest.com/v5" : "https://api.pinterest.com/v5",
    accessToken: env.PINTEREST_ACCESS_TOKEN || undefined,
    appId: env.PINTEREST_APP_ID || undefined,
    appSecret: env.PINTEREST_APP_SECRET || undefined,
    redirectUri: env.PINTEREST_REDIRECT_URI || "http://localhost:8085/callback",
    // Kept outside the project folder so tokens can't be committed by accident.
    tokenFile: join(home, sandbox ? "tokens.sandbox.json" : "tokens.json"),
  };
}
