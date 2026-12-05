# Runbook: connecting the checkout-guard risk model

Audience: the person who deploys the risk model and connects it to the Agent Wallet project.
Until this runbook is followed, the app scores with its built-in rules and says so on /fraud-risk.

## 1. Deploy the container

Build and run it on any container host (Render, Fly.io, Railway, Cloud Run or your own server). Pick an
always-on instance, not a scale-to-zero tier.

```
docker build -t checkout-guard ./checkout-guard
docker run -p 8000:8000 -e RISK_MODEL_TOKEN=... checkout-guard
```

Required environment:

| Variable | Required | Purpose |
| --- | --- | --- |
| `RISK_MODEL_TOKEN` | yes, on any reachable host | Bearer token the website sends. The service refuses to start without it when `HOST` is not loopback. |
| `HOST` | set by the image (`0.0.0.0`) | Listen address. |
| `PORT` | optional (`8000`) | Listen port. |
| `CORS_ALLOW_ORIGINS` | optional | Browser origins allowed to call the service. Leave empty; the website calls it server to server. |
| `WEB_CONCURRENCY` | optional (`2`) | gunicorn workers. |

## 2. Generate the token

```
openssl rand -hex 32
```

Set the same value in two places: the host's `RISK_MODEL_TOKEN`, and the Supabase secret below.

## 3. Set the Supabase secrets (production project only)

Project: `pvbstfycgvcbktqzrang`. Use the Supabase dashboard (Project Settings, Edge Functions, Secrets) or the CLI:

```
supabase secrets set --project-ref pvbstfycgvcbktqzrang \
  RISK_MODEL_URL=https://<your-host>/risk/score \
  RISK_MODEL_TOKEN=<the same token>
```

`RISK_MODEL_URL` must be the public HTTPS URL of `/risk/score`. Never put these values in the repository.

## 4. Verify

Replace `$HOST_URL` and `$TOKEN`.

```
curl -s -o /dev/null -w "%{http_code}\n" $HOST_URL/health                                  # expect 200
curl -s -o /dev/null -w "%{http_code}\n" -X POST $HOST_URL/risk/score -H 'content-type: application/json' -d '{}'
# expect 401 (no token)
curl -s -o /dev/null -w "%{http_code}\n" -X POST $HOST_URL/risk/score -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{}'
# expect 400 (invalid body, but authenticated)
```

Then run one purchase in the app and open /fraud-risk. It should show "Remote model" and the model version. Use the
Test connection button there as well.

## 5. Roll back

Unset the URL to return to the built-in rules:

```
supabase secrets unset --project-ref pvbstfycgvcbktqzrang RISK_MODEL_URL
```

Scoring then uses the rules stub immediately, and /fraud-risk says so.

## 6. When the host is down

The website fails closed. Any action with a score below the one-tap threshold is raised to the one-tap floor,
the reason `RISK_SERVICE_UNAVAILABLE` is attached, and each event is recorded as `fail_closed`. /fraud-risk shows
the service as Down (coral), and anything above the silent limit asks for a tap. Nothing is silently allowed.

## Cold starts

Free-tier hosts may sleep. A cold start can exceed the 1500 ms timeout and cause fail-closed events, which appear
as Down or Degraded. Use an always-on instance.
