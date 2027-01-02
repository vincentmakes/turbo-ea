import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RESOURCE_SORT_KEY,
  RESOURCE_SORTS,
  readResourceSorts,
  writeResourceSorts,
} from "./resourceSortPrefs";

const DEFAULTS = { links: "name", files: "newest" };

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("resourceSortPrefs", () => {
  it("offers three sorts under one key", () => {
    expect(RESOURCE_SORTS).toEqual(["name", "newest", "oldest"]);
    expect(RESOURCE_SORT_KEY).toBe("turboea_resource_sort");
  });

  it("starts with links by name and files newest first", () => {
    expect(readResourceSorts()).toEqual(DEFAULTS);
  });

  it("round-trips a choice per section", () => {
    writeResourceSorts({ links: "oldest", files: "name" });
    expect(window.localStorage.getItem(RESOURCE_SORT_KEY)).toBe(
      '{"links":"oldest","files":"name"}',
    );
    expect(readResourceSorts()).toEqual({ links: "oldest", files: "name" });
  });

  it("replaces only the value it does not know", () => {
    window.localStorage.setItem(RESOURCE_SORT_KEY, '{"links":"size","files":"oldest"}');
    expect(readResourceSorts()).toEqual({ links: "name", files: "oldest" });
    window.localStorage.setItem(RESOURCE_SORT_KEY, '{"links":"newest"}');
    expect(readResourceSorts()).toEqual({ links: "newest", files: "newest" });
  });

  it.each(["not json", "null", "[]", '"name"'])("reads %s as the defaults", (stored) => {
    window.localStorage.setItem(RESOURCE_SORT_KEY, stored);
    expect(readResourceSorts()).toEqual(DEFAULTS);
  });

  it("does not throw when storage is unusable", () => {
    const denied = () => {
      throw new DOMException("denied", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(denied);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(denied);
    expect(() => writeResourceSorts({ links: "oldest", files: "oldest" })).not.toThrow();
    expect(readResourceSorts()).toEqual(DEFAULTS);
  });
});
