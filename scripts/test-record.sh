#!/usr/bin/env bash
# Tests payments-record (manual Paybill / Till / direct M-Pesa recording) and the policy status steps.
# Use a TEST project with fake data only. It creates a few test policies and payments.
#
# One-time, in the SQL Editor of the test project (only the test needs these):
#   grant select on public.insurers to service_role;
#   grant select, insert on public.policies to service_role;
# Needs: migration 20261217_004 applied, payments-record deployed, one client, one insurer,
#        and a staff test user (email + password).
#
#   export API=https://<project-ref>.supabase.co
#   export PUBKEY=<publishable key>
#   export SERVICE_KEY=<secret / service_role key>
#   export TEST_EMAIL=<staff test user email>   export TEST_PASSWORD=<its password>
#   bash scripts/test-record.sh
: "${API:?set API}" "${PUBKEY:?set PUBKEY}" "${SERVICE_KEY:?set SERVICE_KEY}" "${TEST_EMAIL:?set TEST_EMAIL}" "${TEST_PASSWORD:?set TEST_PASSWORD}"

H=(-H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" -H "Content-Type: application/json")
RUN=$RANDOM
pass=0; fail=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1"; pass=$((pass+1)); else echo "FAIL  $1 (expected '$2', got '$3')"; fail=$((fail+1)); fi; }
id_of() { grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4; }

TOKEN=$(curl -s -X POST "$API/auth/v1/token?grant_type=password" -H "apikey: $PUBKEY" -H "Content-Type: application/json" \
  -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASSWORD\"}" | grep -o '"access_token":"[^"]*"' | cut -d'"' -f4)
[ -z "$TOKEN" ] && { echo "Sign-in failed: check API, PUBKEY, TEST_EMAIL and TEST_PASSWORD."; exit 1; }

CLIENT=$(curl -s "$API/rest/v1/clients?select=id&limit=1" "${H[@]}" | id_of)
INSURER=$(curl -s "$API/rest/v1/insurers?select=id&limit=1" "${H[@]}" | id_of)
[ -z "$CLIENT" ] && { echo "No client found. Create one test client first."; exit 1; }
[ -z "$INSURER" ] && { echo "No insurer found (or no select grant on insurers). See the SQL at the top of this script."; exit 1; }

mk_policy() { # $1 status, $2 suffix, $3 extra json fields (optional)
  curl -s -X POST "$API/rest/v1/policies" "${H[@]}" -H "Prefer: return=representation" \
    -d "{\"policy_number\":\"TEST-$RUN-$2\",\"client_id\":\"$CLIENT\",\"insurer_id\":\"$INSURER\",\"status\":\"$1\",\"premium_amount\":1000$3}"
}
policy_status() { curl -s "$API/rest/v1/policies?id=eq.$1&select=status" "${H[@]}" | grep -o '"status":"[a-z]*"' | cut -d'"' -f4; }
pay_field() { curl -s "$API/rest/v1/payments?transaction_reference=eq.$1&select=$2" "${H[@]}" | grep -o "\"$2\":[^,}]*" | head -1 | cut -d: -f2 | tr -d '"'; }
record() { curl -s -w "\n%{http_code}" -X POST "$API/functions/v1/payments-record" -H "Authorization: Bearer ${2:-$TOKEN}" -H "apikey: $PUBKEY" -H "Content-Type: application/json" -d "$1"; }
code_of() { echo "${1##*$'\n'}"; }

NOW=$(date +%Y-%m-%dT%H:%M:%S%:z)
rcpt() { echo "TST$(printf '%07d' $(( (RANDOM * 32768 + RANDOM) % 10000000 )))"; }
R1=$(rcpt); R2=$(rcpt); R3=$(rcpt)

P1=$(mk_policy pending a | id_of)
[ -z "$P1" ] && { echo "Could not create a test policy. See the SQL at the top of this script."; exit 1; }

# 1. Paybill payment recorded against a pending policy: payment confirmed, policy issued
out=$(record "{\"clientId\":\"$CLIENT\",\"policyId\":\"$P1\",\"channel\":\"paybill\",\"receipt\":\"$R1\",\"amount\":1000,\"paidOn\":\"$NOW\"}")
check "record paybill payment (200)" 200 "$(code_of "$out")"
[ "$(code_of "$out")" != 200 ] && echo "      response: $out"
check "response says one policy issued" true "$(echo "$out" | grep -q '"policiesIssued":1' && echo true || echo false)"
check "policy is now issued" issued "$(policy_status "$P1")"
check "payment confirmed" confirmed "$(pay_field "$R1" payment_status)"
check "channel stored" paybill "$(pay_field "$R1" mpesa_channel)"

# 2. The same M-Pesa code again is refused
check "duplicate M-Pesa code refused (409)" 409 "$(code_of "$(record "{\"clientId\":\"$CLIENT\",\"policyId\":\"$P1\",\"channel\":\"paybill\",\"receipt\":\"$R1\",\"amount\":1000,\"paidOn\":\"$NOW\"}")")"

# 3. Bad input and no login
check "bad receipt code refused (400)" 400 "$(code_of "$(record "{\"clientId\":\"$CLIENT\",\"policyId\":\"$P1\",\"channel\":\"till\",\"receipt\":\"123\",\"amount\":1000,\"paidOn\":\"$NOW\"}")")"
check "no valid login refused (401)" 401 "$(code_of "$(record "{\"clientId\":\"$CLIENT\",\"policyId\":\"$P1\",\"channel\":\"till\",\"receipt\":\"$R2\",\"amount\":1000,\"paidOn\":\"$NOW\"}" "invalid-token")")"

# 4. Amount differs from an existing pending payment: refused until staff confirm
PAY=$(curl -s -X POST "$API/rest/v1/payments" "${H[@]}" -H "Prefer: return=representation" \
  -d "{\"client_id\":\"$CLIENT\",\"amount\":500,\"payment_method\":\"mpesa\",\"payment_status\":\"pending\",\"reference\":\"PAY-T$RUN\"}" | id_of)
check "created a pending payment of 500" true "$([ -n "$PAY" ] && echo true || echo false)"
check "amount mismatch refused (409)" 409 "$(code_of "$(record "{\"paymentId\":\"$PAY\",\"channel\":\"direct\",\"receipt\":\"$R3\",\"amount\":400,\"paidOn\":\"$NOW\"}")")"
check "mismatch accepted when staff confirm (200)" 200 "$(code_of "$(record "{\"paymentId\":\"$PAY\",\"channel\":\"direct\",\"receipt\":\"$R3\",\"amount\":400,\"paidOn\":\"$NOW\",\"acceptMismatch\":true}")")"

# 5. Nightly expiry: an issued policy whose end date has passed becomes expired
P2=$(mk_policy issued b ',"start_date":"2019-01-01","end_date":"2020-01-01"' | id_of)
n=$(curl -s -X POST "$API/rest/v1/rpc/expire_policies" "${H[@]}" -d '{}')
check "expiry job ran and changed at least one policy" true "$([ "${n:-0}" -ge 1 ] 2>/dev/null && echo true || echo false)"
check "old issued policy is now expired" expired "$(policy_status "$P2")"

echo; echo "Passed: $pass   Failed: $fail"
[ "$fail" = 0 ]
