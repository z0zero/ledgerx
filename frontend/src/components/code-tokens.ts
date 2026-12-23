export type CodeLanguage = "json" | "http";

export interface CodeToken {
  /** Names are the keys of an object or the names of headers. */
  kind: "name" | "punctuation" | "value";
  text: string;
}

const JSON_TOKEN =
  /(?<name>"(?:[^"\\]|\\.)*"(?=\s*:))|(?<punctuation>[{}[\],:]+)|"(?:[^"\\]|\\.)*"|[^"{}[\],:]+|"/g;

/** Splits code into tokens for coloring. Joined together they are the same text again, whatever the input. */
export function tokenize(code: string, language: CodeLanguage): CodeToken[] {
  return language === "json" ? jsonTokens(code) : httpTokens(code);
}

function jsonTokens(code: string): CodeToken[] {
  return Array.from(code.matchAll(JSON_TOKEN), ({ 0: text, groups }) => {
    if (groups?.name) {
      return { kind: "name", text };
    }
    return { kind: groups?.punctuation ? "punctuation" : "value", text };
  });
}

function httpTokens(message: string): CodeToken[] {
  return message.split(/(?<=\n)/).flatMap((line, index) => {
    const colon = line.indexOf(":");
    // The first line is the request or the status, and may contain a colon as well.
    if (index === 0 || colon === -1) {
      return [{ kind: "value", text: line }];
    }
    return [
      { kind: "name", text: line.slice(0, colon) },
      { kind: "punctuation", text: ":" },
      { kind: "value", text: line.slice(colon + 1) },
    ];
  });
}
