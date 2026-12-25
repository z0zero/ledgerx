import { expect, test, type APIResponse } from "@playwright/test";

const HARDENED = {
  "content-security-policy": expect.stringContaining("script-src 'self';"),
  "permissions-policy": expect.stringContaining("geolocation=()"),
  "referrer-policy": "same-origin",
  "x-content-type-options": "nosniff",
};

/** The refused ones, after a check that they speak the language of the API. */
async function refusalsAmong(answers: APIResponse[]) {
  const refused = answers.filter((answer) => answer.status() === 429);
  for (const answer of refused) {
    const problem = (await answer.json()) as { code: string; requestId: string };
    expect(answer.headers()).toMatchObject({
      ...HARDENED,
      "content-type": "application/problem+json",
      "retry-after": expect.stringMatching(/^\d+$/),
      "x-request-id": problem.requestId,
    });
    expect(problem.code).toBe("RATE_LIMITED");
  }
  return refused;
}

test("pages and assets arrive with the security headers", async ({ request }) => {
  const page = await request.get("/");
  const [asset] = /\/assets\/[^"]+\.js/.exec(await page.text()) ?? [];

  expect(page.headers()).toMatchObject(HARDENED);
  for (const address of ["/wallets", asset ?? "no asset"]) {
    const answer = await request.get(address);
    expect(answer.ok(), address).toBe(true);
    expect(answer.headers(), address).toMatchObject(HARDENED);
  }
});

test("a flood of sign-ins is refused", async ({ request }) => {
  const answers = await Promise.all(
    Array.from({ length: 40 }, (_, index) =>
      request.post("/api/v1/auth/login", {
        data: { email: `nobody-${index}@example.com`, password: "wrong password" },
      }),
    ),
  );

  // Only the web server asks for a wait of two seconds. On a slow computer the backend refuses some of the others as well,
  // because it checks few passwords at a time.
  const refused = await refusalsAmong(answers);
  expect(refused.filter((answer) => answer.headers()["retry-after"] === "2").length).toBeGreaterThan(10);
});

test("more than two simulations at the same time are refused", async ({ request }) => {
  const session = await request.post("/api/v1/auth/demo", { data: {} });
  const { accessToken } = (await session.json()) as { accessToken: string };

  const answers = await Promise.all(
    Array.from({ length: 10 }, () =>
      request.post("/api/v1/sandbox/simulations", {
        headers: { Authorization: `Bearer ${accessToken}` },
        data: { scenario: "CONCURRENT_TRANSFERS", config: { requestCount: 50 } },
      }),
    ),
  );

  expect(answers.filter((answer) => answer.status() === 201).length).toBeGreaterThan(0);
  expect((await refusalsAmong(answers)).length).toBeGreaterThan(0);
});
