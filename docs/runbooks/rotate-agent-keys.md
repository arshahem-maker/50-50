# Runbook: rotate or revoke an agent key

**When:** a key may have leaked, or an agent is being retired.

1. In the web app, open **Agents**, find the agent, and choose **Revoke**. This revokes the agent's keys and its active mandates in one step.
2. To rotate instead: create a new agent with the same name, update the agent's configuration with the new key, then revoke the old agent.
3. Confirm: call `GET /v1/balance` with the old key. It must return 401 `UNAUTHORIZED`.
4. Record the rotation in the build log or your incident notes.
