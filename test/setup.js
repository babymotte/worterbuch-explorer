import { afterEach, beforeEach } from "vitest";
import { cleanup } from "@testing-library/react";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Recent Node versions define their own localStorage global, which shadows the
// one provided by jsdom, so we use a simple in-memory implementation instead.
const items = new Map();
const localStorageStub = {
  getItem: (key) => (items.has(key) ? items.get(key) : null),
  setItem: (key, value) => void items.set(key, String(value)),
  removeItem: (key) => void items.delete(key),
  clear: () => items.clear(),
};
Object.defineProperty(globalThis, "localStorage", {
  value: localStorageStub,
  configurable: true,
});
Object.defineProperty(window, "localStorage", {
  value: localStorageStub,
  configurable: true,
});

// React Router passes jsdom's AbortSignal to Node's Request, which rejects it.
// Without this every navigation fails.
const NodeRequest = globalThis.Request;
globalThis.Request = class extends NodeRequest {
  constructor(input, init = {}) {
    super(input, { ...init, signal: undefined });
  }
};

beforeEach(() => localStorage.clear());
afterEach(() => cleanup());
