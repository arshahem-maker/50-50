#!/usr/bin/env bash
# Concurrency smoke test for wallet_transfer. Needs psql and a running local database.
# Session A calls wallet_transfer for 800 and holds the wallet row locks (open transaction, sleeps 3s).
# Session B starts 1s later and asks for another 800. It must block on the lock, then fail with
# INSUFFICIENT_FUNDS once A commits, because the balance is only 1000. Exactly one transfer succeeds.
set -euo pipefail

PGURL="${PGURL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
ARSH='11111111-1111-4111-8111-111111111111'
MAYA='22222222-2222-4222-8222-222222222222'
AGENT='ab000000-0000-4000-8000-0000000000c1'
RUN="$RANDOM$RANDOM"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

psql "$PGURL" -v ON_ERROR_STOP=1 -q -c "
  insert into public.agents (id, owner_id, name) values ('$AGENT', '$ARSH', 'Concurrency agent')
  on conflict (id) do nothing;
  update public.wallets set balance_cents = 1000 where user_id = '$ARSH';
  update public.spend_limits set daily_cap_cents = 9000000000, paused = false where user_id = '$ARSH';
"

(
  psql "$PGURL" -v ON_ERROR_STOP=1 -q -At <<SQL > "$TMP/a.out" 2>&1 || echo "A_FAILED" >> "$TMP/a.out"
begin;
select public.wallet_transfer('$ARSH','$MAYA', 800, '$AGENT', 'conc-a', 0, '{}', 'silent', 'conc-a-$RUN');
select pg_sleep(3);
commit;
select 'A_OK';
SQL
) &
A_PID=$!

sleep 1
set +e
psql "$PGURL" -v ON_ERROR_STOP=1 -q -At -c \
  "select public.wallet_transfer('$ARSH','$MAYA', 800, '$AGENT', 'conc-b', 0, '{}', 'silent', 'conc-b-$RUN');" \
  > "$TMP/b.out" 2>&1
B_STATUS=$?
set -e
wait "$A_PID" || true

FINAL=$(psql "$PGURL" -At -c "select balance_cents from public.wallets where user_id = '$ARSH';")
A_OK=$(grep -c "A_OK" "$TMP/a.out" || true)

echo "A committed: $A_OK (1 = yes)"
echo "B exit code: $B_STATUS (non-zero = rejected)"
echo "B message:   $(tr -d '\n' < "$TMP/b.out" | head -c 200)"
echo "final balance: $FINAL"

if [[ "$A_OK" == "1" && "$B_STATUS" != "0" && "$FINAL" == "200" ]] && grep -q "INSUFFICIENT_FUNDS" "$TMP/b.out"; then
  echo "PASS: exactly one of two competing transfers succeeded"
else
  echo "FAIL: concurrency invariant violated"
  exit 1
fi
