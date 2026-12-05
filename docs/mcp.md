# MCP server

The `apps/mcp` server exposes the Agent API to Claude and other MCP clients as seven tools:
`get_balance`, `search_offers`, `create_mandate`, `buy_offer`, `send_money`, `get_approval_status`, `list_ledger`.

Limits are enforced by the platform, not by the client. A result that says "waiting for human approval" means the owner must approve first. The agent should wait, not retry.

## Build

```bash
pnpm --filter @agent-wallet/mcp build   # writes apps/mcp/dist/index.js
```

## Claude Code

```bash
claude mcp add agent-wallet \
  -e AGENT_WALLET_API_URL=https://<project-ref>.supabase.co/functions/v1/agent-api \
  -e AGENT_WALLET_API_KEY=aw_test_<prefix>_<secret> \
  -- node /absolute/path/to/apps/mcp/dist/index.js
```

## Claude Desktop

```json
{
  "mcpServers": {
    "agent-wallet": {
      "command": "node",
      "args": ["/absolute/path/to/apps/mcp/dist/index.js"],
      "env": {
        "AGENT_WALLET_API_URL": "https://<project-ref>.supabase.co/functions/v1/agent-api",
        "AGENT_WALLET_API_KEY": "aw_test_<prefix>_<secret>"
      }
    }
  }
}
```

The API key is read once at startup and never written to stdout or stderr. Create keys in the web app under Agents. The key is shown once.

## Idempotency

`buy_offer` and `send_money` generate an `Idempotency-Key` for each call, so a retried tool call cannot charge twice.
