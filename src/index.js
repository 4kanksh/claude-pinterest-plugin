#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { PinterestClient } from "./client.js";
import { loadConfig } from "./config.js";
import { createServer } from "./server.js";

// stdout carries the MCP protocol, so nothing else may be printed there.
await createServer(new PinterestClient(loadConfig())).connect(new StdioServerTransport());
