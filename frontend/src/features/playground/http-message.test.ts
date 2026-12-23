import { expect, it } from "vitest";
import { messageHead, readableBody } from "@/features/playground/http-message";

it("writes the head of a message the way it is sent", () => {
  const headers = [
    { name: "Idempotency-Key", value: "4d6a" },
    { name: "Authorization", value: "Bearer ••••••" },
  ];
  expect(messageHead("POST /api/v1/transfers", headers)).toBe(
    "POST /api/v1/transfers\nIdempotency-Key: 4d6a\nAuthorization: Bearer ••••••",
  );
});

it("spreads JSON over several lines", () => {
  expect(readableBody('{"amount":80000,"errors":[]}')).toBe('{\n  "amount": 80000,\n  "errors": []\n}');
});

it.each(["<html>502 Bad Gateway</html>", '{"amount":800', ""])("leaves %j as it is", (body) => {
  expect(readableBody(body)).toBe(body);
});
