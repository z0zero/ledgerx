import { describe, expect, it } from "vitest";
import { cn } from "./utils";

describe("cn", () => {
  it("keeps a type size next to a text color", () => {
    expect(cn("text-title", "text-success")).toBe("text-title text-success");
  });

  it("lets later classes win within the same property", () => {
    expect(cn("text-title", "text-body")).toBe("text-body");
    expect(cn("px-4 text-success", false, "px-2 text-danger")).toBe("px-2 text-danger");
  });
});
