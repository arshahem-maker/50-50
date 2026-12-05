#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { AgentApi } from './api.ts';
import { createServer } from './server.ts';

/**
 * Stdio entry point. Configure with AGENT_WALLET_API_URL and AGENT_WALLET_API_KEY.
 * The key is read once and never written to stdout or stderr.
 */
const baseUrl = process.env.AGENT_WALLET_API_URL;
const apiKey = process.env.AGENT_WALLET_API_KEY;
if (!baseUrl || !apiKey) {
  console.error('AGENT_WALLET_API_URL and AGENT_WALLET_API_KEY are required');
  process.exit(1);
}

const server = createServer(new AgentApi({ baseUrl, apiKey }));
await server.connect(new StdioServerTransport());
