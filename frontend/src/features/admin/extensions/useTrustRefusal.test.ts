/**
 * The refusal codes the hook words must be the ones the trust and untrust
 * routes answer with, so they are pinned here and compared with the backend.
 */
import fs from "node:fs";
import path from "node:path";

import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ApiError } from "@/api/client";
import "@/i18n";
import en from "@/i18n/locales/en/admin.json";
import { itSourceScan } from "@/test/sourceScan";

import { REFUSAL_KEYS, useTrustRefusal } from "./useTrustRefusal";

const SERVICES = path.resolve(
  __dirname,
  "../../../../../backend/app/services/extensions",
);
const read = (file: string) => fs.readFileSync(path.join(SERVICES, file), "utf-8");

/** `NAME = "code"` at the start of a line. */
function constants(source: string): Map<string, string> {
  return new Map([...source.matchAll(/^([A-Z_]+) = "([a-z_]+)"$/gm)].map((m) => [m[1], m[2]]));
}

const labels = en as Record<string, string>;

describe("useTrustRefusal", () => {
  it("words exactly these codes", () => {
    expect([...REFUSAL_KEYS.keys()].sort()).toEqual([
      "catalogue_unreachable",
      "community_disabled",
      "fingerprint_mismatch",
      "in_app_trust_disabled",
      "not_a_full_extension",
      "not_in_catalogue",
      "publisher_key_mismatch",
      "publisher_key_unusable",
      "publisher_not_trusted",
      "publisher_set_on_server",
      "revoked",
    ]);
  });

  it("gives each its own sentence, never the server's", () => {
    const { result } = renderHook(() => useTrustRefusal());
    const texts = [...REFUSAL_KEYS].map(([code, key]) => {
      const text = result.current(new ApiError("server words", 409, { code, message: "server words" }));
      expect(text).toBe(labels[key]);
      return text;
    });
    expect(new Set(texts).size).toBe(REFUSAL_KEYS.size);
  });

  it("keeps the server's message for any other code", () => {
    const { result } = renderHook(() => useTrustRefusal());
    expect(result.current(new ApiError("Odd.", 400, { code: "odd", message: "Odd." }))).toBe("Odd.");
  });

  itSourceScan("covers every code the backend can refuse with", () => {
    const trust = read("publisher_trust.py");
    const catalogue = read("community_catalog.py");
    const cat = constants(catalogue);
    const own = constants(trust);
    const code = (name: string) =>
      own.get(name) ??
      cat.get(trust.match(new RegExp(`^${name} = cat\\.([A-Z_]+)$`, "m"))?.[1] ?? "");

    const refusals = trust.slice(trust.search(/^REFUSALS\b/m));
    const table = refusals.slice(0, refusals.indexOf("\n}"));
    const names = [...table.matchAll(/^ {4}([A-Z_]+): \(/gm)].map((m) => m[1]);
    expect(names.length).toBeGreaterThanOrEqual(7);

    const fresh = catalogue.slice(catalogue.search(/^async def fresh_entry\b/m));
    const body = fresh.slice(0, fresh.indexOf("\nasync def ", 1));
    const raised = [...body.matchAll(/raise CommunityError\(([A-Z_]+)\)/g)].map((m) => m[1]);
    expect(new Set(raised).size).toBeGreaterThanOrEqual(4);

    const codes = [...names.map(code), ...raised.map((name) => cat.get(name))];
    expect([...new Set(codes)].sort()).toEqual([...REFUSAL_KEYS.keys()].sort());
  });
});
