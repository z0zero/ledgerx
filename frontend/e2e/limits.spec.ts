import { expect, test } from "@playwright/test";

test("the web server refuses a flood of sign-ins in the format of the API", async ({ request }) => {
  const answers = await Promise.all(
    Array.from({ length: 40 }, (_, index) =>
      request.post("/api/v1/auth/login", {
        data: { email: `nobody-${index}@example.com`, password: "wrong password" },
      }),
    ),
  );

  const refused = answers.filter((answer) => answer.status() === 429);
  expect(refused.length).toBeGreaterThan(10);
  for (const answer of refused) {
    const problem = (await answer.json()) as { code: string; requestId: string };
    expect(answer.headers()).toMatchObject({
      "content-type": "application/problem+json",
      "retry-after": "2",
      "x-request-id": problem.requestId,
    });
    expect(problem.code).toBe("RATE_LIMITED");
  }
});
