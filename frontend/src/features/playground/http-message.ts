import type { HttpHeader } from "@/lib/api/types";

/** The part of an HTTP message above the body. The first line is the request or the status. */
export function messageHead(firstLine: string, headers: HttpHeader[]) {
  return [firstLine, ...headers.map(({ name, value }) => `${name}: ${value}`)].join("\n");
}

/** Bodies are sent without line breaks. Anything that is not JSON stays as it is. */
export function readableBody(body: string) {
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
}
