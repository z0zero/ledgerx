import { check } from "k6";
import exec from "k6/execution";
import http from "k6/http";

/*
 * Steady traffic from many users who pay, run out of money and send payments twice. Speed is only half of the result: when it is
 * over, every ledger has to be in balance and nobody may own more or less than before.
 */

const API = `${__ENV.LEDGERX_URL}/api/v1`;
const USERS = 20;
const EVERY_TENTH = 10;

// Being declined is an answer, not a failure.
http.setResponseCallback(http.expectedStatuses(200, 201, 422));

export const options = {
  scenarios: {
    transfers: {
      executor: "constant-arrival-rate",
      rate: Number(__ENV.RATE),
      timeUnit: "1s",
      duration: __ENV.DURATION,
      preAllocatedVUs: 100,
    },
  },
  thresholds: {
    checks: ["rate==1"],
    dropped_iterations: ["count==0"],
    "http_req_duration{name:transfer}": ["p(95)<250"],
  },
  summaryTrendStats: ["med", "p(95)", "p(99)", "max"],
};

/** Demo users with two wallets each. Together these hold Rp100.000. */
export function setup() {
  return Array.from({ length: USERS }, () => {
    const token = http.post(`${API}/auth/demo`, "{}", json()).json("accessToken");
    const { wallets, totalBalance } = http.get(`${API}/wallets`, json(token)).json();
    return { token, wallets: wallets.map(({ id }) => id), totalBalance };
  });
}

export default function (users) {
  const { token, wallets } = users[Math.floor(Math.random() * users.length)];
  const [source, destination] = Math.random() < 0.5 ? wallets : wallets.toReversed();
  const number = exec.scenario.iterationInTest;
  const body = JSON.stringify({
    sourceWalletId: source,
    destinationWalletId: destination,
    amount: 1 + Math.floor(Math.random() * 60_000),
  });
  const send = () => http.post(`${API}/transfers`, body, json(token, `load-test-${number}`));

  const answer = send();
  check(answer, {
    "is completed or declined": ({ status, body: text }) =>
      status === 201 || (status === 422 && text.includes("INSUFFICIENT_FUNDS")),
  });
  if (number % EVERY_TENTH === 0) {
    check(send(), {
      "gets the original answer when it is repeated": ({ status, headers, body: text }) =>
        headers["Idempotency-Replayed"] === "true" && status === answer.status && text === answer.body,
    });
  }
}

export function teardown(users) {
  for (const { token, totalBalance } of users) {
    check(http.get(`${API}/ledger/reconciliation`, json(token)), {
      "books are balanced": (report) => report.json("balanced") === true,
    });
    check(http.get(`${API}/wallets`, json(token)), {
      "total funds are unchanged": (list) => list.json("totalBalance") === totalBalance,
    });
  }
}

function json(token, idempotencyKey) {
  const headers = { "Content-Type": "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (idempotencyKey) {
    headers["Idempotency-Key"] = idempotencyKey;
  }
  return { headers, tags: { name: idempotencyKey ? "transfer" : "other" } };
}
