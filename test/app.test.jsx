import React from "react";
import { beforeEach, expect, test, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createBrowserRouter } from "react-router-dom";
import AppRouterProvider from "../src/components/AppRouterProvider";
import axios from "axios";
import packageJson from "../package.json";
import App from "../src/components/App";
import ServerManagement, {
  useServers,
} from "../src/components/ServerManagement";

const { attempts } = vi.hoisted(() => ({ attempts: [] }));

vi.mock("worterbuch-js", () => ({
  connect: (urls, authToken) =>
    new Promise((resolve, reject) => {
      attempts.push({ url: urls[0], authToken, resolve, reject });
    }),
}));

const A = { scheme: "ws", endpoints: ["a:80"] };
const B = { scheme: "ws", endpoints: ["b:80"] };
const C = { scheme: "ws", endpoints: ["c:80"] };

let servers;

function ServersProbe() {
  servers = useServers();
  return null;
}

// Mirrors the parts of the worterbuch-js 2.0.0 client used by the app.
function mockClient(serverAddress) {
  const client = {
    serverAddress,
    subscriptions: [],
    clientId: () => "client-id",
    setClientName: vi.fn(),
    pLs: () => Promise.resolve([]),
    set: vi.fn(() => Promise.resolve()),
    pGet: vi.fn(() => Promise.resolve([])),
    pDelete: vi.fn(() => Promise.resolve([])),
    unsubscribe: vi.fn(),
    lock: vi.fn(() => Promise.resolve()),
    acquireLock: vi.fn(() => new Promise(() => {})),
    releaseLock: vi.fn(() => Promise.resolve()),
    pSubscribe: vi.fn((pattern, onEvent) => {
      let reject;
      const promise = new Promise((_, rej) => (reject = rej));
      client.subscriptions.push({ pattern, onEvent, reject });
      return Object.assign(promise, {
        transactionId: client.subscriptions.length,
      });
    }),
    close: vi.fn(() => setTimeout(() => client.onclose?.(), 0)),
  };
  return client;
}

const settle = () =>
  act(() => new Promise((resolve) => setTimeout(resolve, 50)));

async function startApp(knownServers, selected = 0, Wrapper = React.Fragment) {
  localStorage.setItem(
    "worterbuch.explorer.knownServers",
    JSON.stringify(knownServers),
  );
  localStorage.setItem("worterbuch.explorer.server", String(selected));
  const router = createBrowserRouter([
    {
      path: "*",
      element: (
        <ServerManagement>
          <ServersProbe />
          <App />
        </ServerManagement>
      ),
    },
  ]);
  render(
    <Wrapper>
      <AppRouterProvider router={router} />
    </Wrapper>,
  );
  await settle();
}

async function accept(attempt) {
  const client = mockClient(attempt.url);
  await act(async () => attempt.resolve(client));
  await settle();
  return client;
}

async function click(element) {
  await act(async () => fireEvent.click(element));
  await settle();
}

async function setValue(key) {
  fireEvent.change(screen.getByLabelText("Key"), { target: { value: key } });
  await click(screen.getByText("Set"));
}

beforeEach(() => {
  attempts.length = 0;
  window.history.replaceState(null, "", "/");
  vi.spyOn(console, "log").mockImplementation(() => {});
});

test("switching servers while connecting discards the obsolete connection", async () => {
  await startApp([A, B]);
  await act(async () => servers.selectServer(1));
  await settle();
  expect(attempts.map((a) => a.url)).toEqual(["ws://a:80/ws", "ws://b:80/ws"]);

  const clientA = await accept(attempts[0]);
  expect(clientA.close).toHaveBeenCalled();
  expect(servers.connectionStatus.status).not.toBe("ok");

  const clientB = await accept(attempts[1]);
  expect(servers.connectionStatus.status).toBe("ok");
  await setValue("key");
  expect(clientA.set).not.toHaveBeenCalled();
  expect(clientB.set).toHaveBeenCalledTimes(1);
});

test("a failing obsolete connection attempt does not affect the current one", async () => {
  await startApp([A, B]);
  await act(async () => servers.selectServer(1));
  await settle();
  await accept(attempts[1]);

  vi.spyOn(console, "error").mockImplementation(() => {});
  await act(async () => attempts[0].reject(new Error("timeout")));
  await settle();
  expect(servers.connectionStatus.status).toBe("ok");
});

test("removing the selected server connects to the one selected instead", async () => {
  await startApp([A, B]);
  const clientA = await accept(attempts[0]);

  await act(async () => servers.removeServer(0));
  await settle();
  expect(clientA.close).toHaveBeenCalled();
  expect(servers.knownServers).toEqual([B]);
  expect(attempts.map((a) => a.url)).toEqual(["ws://a:80/ws", "ws://b:80/ws"]);
});

test("removing another server keeps the connection", async () => {
  await startApp([A, B, C], 1);
  const clientB = await accept(attempts[0]);

  await act(async () => servers.removeServer(0));
  await settle();
  expect(servers.knownServers[servers.selectedServer]).toEqual(B);
  expect(clientB.close).not.toHaveBeenCalled();
  expect(attempts).toHaveLength(1);
});

test("changing the auth token reconnects with the new token", async () => {
  await startApp([A]);
  const client = await accept(attempts[0]);

  await act(async () => servers.updateServer(0, { ...A, authToken: "new" }));
  await settle();
  expect(client.close).toHaveBeenCalled();
  expect(attempts).toHaveLength(2);
  expect(attempts[1].authToken).toBe("new");
});

test("removing the only server while the tree has entries does not crash", async () => {
  await startApp([A]);
  const client = await accept(attempts[0]);
  await click(screen.getByText("Subscribe"));
  await act(async () =>
    client.subscriptions[0].onEvent({
      keyValuePairs: [{ key: "some-key", value: 1 }],
    }),
  );
  expect(screen.getByText(/some-key/)).toBeTruthy();

  await act(async () => servers.removeServer(0));
  await settle();
  expect(screen.queryByText(/Unexpected Application Error/)).toBeNull();
  expect(screen.queryByText(/some-key/)).toBeNull();
  expect(servers.connectionStatus.message).toBe("No server selected");
});

test("the subscription defaults to #", async () => {
  await startApp([A]);
  expect(screen.getByLabelText("Subscription").value).toBe("#");
});

test("a rejected subscription is reported and not retried by auto subscribe", async () => {
  localStorage.setItem(
    "worterbuch.explorer.autoSubscribes",
    JSON.stringify({ "ws://a:80/ws": true }),
  );
  await startApp([A]);
  const client = await accept(attempts[0]);
  expect(client.subscriptions).toHaveLength(1);

  await act(async () =>
    client.subscriptions[0].reject(new Error("not allowed")),
  );
  await settle();
  expect(screen.getByText(/Could not subscribe.*not allowed/)).toBeTruthy();
  expect(screen.getByText("Subscribe")).toBeTruthy();
  expect(client.subscriptions).toHaveLength(1);

  await click(screen.getByText("Subscribe"));
  expect(client.subscriptions).toHaveLength(2);
});

test("a rejected set is reported", async () => {
  await startApp([A]);
  const client = await accept(attempts[0]);
  client.set.mockImplementation(() =>
    Promise.reject(new Error("key is locked")),
  );
  await setValue("key");
  expect(screen.getByText(/Could not set.*key is locked/)).toBeTruthy();
});

test("a rejected get is reported", async () => {
  await startApp([A]);
  const client = await accept(attempts[0]);
  client.pGet.mockImplementation(() =>
    Promise.reject(new Error("not allowed")),
  );
  await click(screen.getByLabelText("Save matching values as JSON"));
  expect(screen.getByText(/Could not get.*not allowed/)).toBeTruthy();
});

test("a rejected delete is reported", async () => {
  await startApp([A]);
  const client = await accept(attempts[0]);
  client.pDelete.mockImplementation(() =>
    Promise.reject(new Error("not allowed")),
  );
  await click(screen.getByText("Subscribe"));
  await act(async () =>
    client.subscriptions[0].onEvent({
      keyValuePairs: [{ key: "some-key", value: 1 }],
    }),
  );
  await click(screen.getByLabelText("Delete"));
  await click(screen.getByText("Delete"));
  expect(screen.getByText(/Could not delete.*not allowed/)).toBeTruthy();
});

test("a failed import is reported", async () => {
  vi.spyOn(axios, "post").mockRejectedValue(new Error("Network Error"));
  await startApp([A]);
  await accept(attempts[0]);
  await click(screen.getByLabelText("Settings"));

  const file = new File(["{}"], "dump.json.gz");
  file.arrayBuffer = () => Promise.resolve(new ArrayBuffer(2));
  const input = document.querySelector('input[accept=".json.gz"]');
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() =>
    expect(screen.getByText("Import failed: Network Error")).toBeTruthy(),
  );
});

test.each([
  ["ws", "a:8080", "http://a:8080/api/v1"],
  ["wss", "a", "https://a/api/v1"],
  ["wss", "ws1.example:8443", "https://ws1.example:8443/api/v1"],
  ["ws", "[::1]:8080", "http://[::1]:8080/api/v1"],
])("settings for %s://%s use %s", async (scheme, endpoint, apiUrl) => {
  const post = vi.spyOn(axios, "post").mockResolvedValue({});
  await startApp([{ scheme, endpoints: [endpoint], authToken: "token" }]);
  await accept(attempts[0]);
  await click(screen.getByLabelText("Settings"));

  const links = [...document.querySelectorAll("a[href]")].map((a) =>
    a.getAttribute("href"),
  );
  expect(links).toEqual([
    `${apiUrl}/export`,
    `${apiUrl}/debug/flamegraph/live`,
    `${apiUrl}/debug/heap/live`,
  ]);

  post.mockClear();
  await click(screen.getByText("Set", { selector: ".MuiDrawer-root button" }));
  const file = new File(["{}"], "dump.json.gz");
  file.arrayBuffer = () => Promise.resolve(new ArrayBuffer(2));
  const input = document.querySelector('input[accept=".json.gz"]');
  fireEvent.change(input, { target: { files: [file] } });
  await settle();
  expect(post.mock.calls.map(([url]) => url)).toEqual([
    `${apiUrl}/login`,
    `${apiUrl}/import`,
  ]);
});

test.each([
  ["ws", "a:8080", "some/key", "http://a:8080/api/v1/get/some/key"],
  ["wss", "ws1.example", "some/key", "https://ws1.example/api/v1/get/some/key"],
  ["ws", "wsserver:80", "50% off", "http://wsserver:80/api/v1/get/50%25%20off"],
])("API links for %s://%s and key %s", async (scheme, endpoint, key, url) => {
  const open = vi.spyOn(window, "open").mockImplementation(() => null);
  const writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  await startApp([{ scheme, endpoints: [endpoint] }]);
  const client = await accept(attempts[0]);
  await click(screen.getByText("Subscribe"));
  await act(async () =>
    client.subscriptions[0].onEvent({ keyValuePairs: [{ key, value: 1 }] }),
  );

  await click(screen.getByLabelText("Open GET Api Link"));
  expect(open.mock.calls.at(-1)[0]).toBe(url);

  await click(screen.getByLabelText("Copy"));
  await click(screen.getByText("Copy Link"));
  expect(writeText).toHaveBeenCalledWith(url);
});

test.each([[0], [false], [""], [null]])(
  "a key with value %j stays in the tree when its last child is deleted",
  async (value) => {
    await startApp([A]);
    const client = await accept(attempts[0]);
    await click(screen.getByText("Subscribe"));
    const { onEvent } = client.subscriptions[0];
    await act(async () =>
      onEvent({
        keyValuePairs: [
          { key: "parent", value },
          { key: "parent/child", value: 1 },
          { key: "no-value/child", value: 1 },
        ],
      }),
    );
    await act(async () =>
      onEvent({
        deleted: [
          { key: "parent/child", value: 1 },
          { key: "no-value/child", value: 1 },
        ],
      }),
    );
    expect(screen.getByText(/^parent =/)).toBeTruthy();
    expect(screen.queryByText(/no-value/)).toBeNull();
  },
);

// Starts the app with one lock row per key.
async function startWithLockRows(keys, Wrapper) {
  await startApp([A], 0, Wrapper);
  const client = await accept(attempts.at(-1));
  for (const key of keys) {
    await click(screen.getByLabelText("Add lock"));
    const input = screen
      .getAllByLabelText("Key", { selector: "[role=combobox]" })
      .at(-1);
    fireEvent.change(input, { target: { value: key } });
  }
  await settle();
  return client;
}

const removeRow = (index) =>
  click(screen.getAllByLabelText("Remove", { selector: "button" })[index]);

test("removing an unlocked row does not release another row's lock", async () => {
  const client = await startWithLockRows(["key", "key"]);
  await click(screen.getAllByText("Lock Now")[0]);
  await removeRow(1);
  expect(client.releaseLock).not.toHaveBeenCalled();
  expect(screen.getByText("Locked")).toBeTruthy();
});

test("removing a waiting row does not release another row's lock", async () => {
  const client = await startWithLockRows(["key", "key"]);
  await click(screen.getAllByText("Lock Now")[0]);
  await click(screen.getByText("Try Lock"));
  await removeRow(1);
  expect(client.releaseLock).not.toHaveBeenCalled();
  expect(screen.getByText("Locked")).toBeTruthy();
});

test.each([["Lock Now"], ["Try Lock"]])(
  "removing a row after %s releases its lock exactly once",
  async (button) => {
    const client = await startWithLockRows(["key"], React.StrictMode);
    await click(screen.getByText(button));
    await removeRow(0);
    expect(client.releaseLock.mock.calls).toEqual([["key"]]);
  },
);

test("releasing a lock resets all rows holding it", async () => {
  const client = await startWithLockRows(["key", "key", "other"]);
  for (let i = 0; i < 3; i++) {
    await click(screen.getAllByText("Lock Now")[0]);
  }
  expect(screen.getAllByText("Locked")).toHaveLength(3);
  await click(screen.getAllByText("Release Lock")[0]);
  expect(client.releaseLock.mock.calls).toEqual([["key"]]);
  expect(screen.getAllByText("Locked")).toHaveLength(1);
});

const schemeSelect = () =>
  screen.getByLabelText("Scheme", { selector: "[role=combobox]" });
const endpointsInput = () =>
  screen.getByLabelText("Endpoints", { selector: "input" });
const type = (input, value) => fireEvent.change(input, { target: { value } });

// Opens the server edit form, for the known server at index if one is given.
async function openEditForm(index) {
  await click(screen.getByText("Edit"));
  if (index !== undefined) {
    await click(
      screen.getAllByLabelText("Edit", { selector: "button" })[index],
    );
  }
}

test("edit form shows the scheme of the edited server and keeps it", async () => {
  await startApp([A, { ...B, scheme: "wss" }]);
  await accept(attempts[0]);
  await openEditForm(1);
  expect(schemeSelect().textContent).toBe("wss");
  expect(endpointsInput().value).toBe("b:80");

  type(screen.getByLabelText("Auth Token"), "token");
  await click(screen.getByText("Update"));
  expect(servers.knownServers).toEqual([
    A,
    { ...B, scheme: "wss", authToken: "token" },
  ]);
});

test("editing the endpoints of the selected server updates it and reconnects", async () => {
  await startApp([A, B]);
  const client = await accept(attempts[0]);
  await openEditForm(0);
  type(endpointsInput(), "new:80, other:80");
  await click(screen.getByText("Update"));

  expect(servers.knownServers).toEqual([
    { scheme: "ws", endpoints: ["new:80", "other:80"], authToken: null },
    B,
  ]);
  expect(servers.selectedServer).toBe(0);
  expect(client.close).toHaveBeenCalled();
  expect(attempts.map((a) => a.url)).toEqual(["ws://a:80/ws", "ws://new:80/ws"]);
});

test("editing the endpoints of another server keeps the connection", async () => {
  await startApp([A, B]);
  const client = await accept(attempts[0]);
  await openEditForm(1);
  type(endpointsInput(), "new:80");
  await click(screen.getByText("Update"));

  expect(servers.knownServers.map((s) => s.endpoints)).toEqual([
    ["a:80"],
    ["new:80"],
  ]);
  expect(client.close).not.toHaveBeenCalled();
  expect(attempts).toHaveLength(1);
});

test("the edited server is still the one updated after removing another", async () => {
  await startApp([A, B, C], 2);
  await accept(attempts[0]);
  await openEditForm(1);
  await act(async () => servers.removeServer(0));
  type(endpointsInput(), "new:80");
  await click(screen.getByText("Update"));
  expect(servers.knownServers.map((s) => s.endpoints)).toEqual([
    ["new:80"],
    ["c:80"],
  ]);
});

test("updating a server without changes leaves it alone", async () => {
  await startApp([A]);
  const client = await accept(attempts[0]);
  await openEditForm(0);
  await click(screen.getByText("Update"));
  expect(servers.knownServers).toEqual([A]);
  expect(client.close).not.toHaveBeenCalled();
});

test("servers cannot be edited into a duplicate of another", async () => {
  await startApp([A, B]);
  await openEditForm(0);
  type(endpointsInput(), "b:80");
  expect(screen.getByText("Update").disabled).toBe(true);
});

test("servers without endpoints cannot be added or saved", async () => {
  await startApp([A]);
  await openEditForm();
  expect(screen.getByText("Add").disabled).toBe(true);
  type(endpointsInput(), " , ");
  expect(screen.getByText("Add").disabled).toBe(true);
  type(endpointsInput(), "b:80,");
  await click(screen.getByText("Add"));
  expect(servers.knownServers.map((s) => s.endpoints)).toEqual([
    ["a:80"],
    ["b:80"],
  ]);

  await click(screen.getAllByLabelText("Edit", { selector: "button" })[0]);
  type(endpointsInput(), "");
  expect(screen.getByText("Update").disabled).toBe(true);
});

test("cancelling an edit returns to adding servers", async () => {
  await startApp([A]);
  await openEditForm(0);
  await click(screen.getByText("Cancel"));
  expect(endpointsInput().value).toBe("");
  expect(screen.getByText("Add")).toBeTruthy();
  expect(screen.queryByText("Cancel")).toBeNull();
});

test.each([
  ["/100%", "100%"],
  ["/50%%20off", "50% off"],
  ["/%E4/key", "%E4/key"],
  ["/a%20b/%C3%A4/%3F/%23", "a b/ä/?/#"],
])("the path %s is shown as subscription %s", async (path, subscription) => {
  window.history.replaceState(null, "", path);
  await startApp([A]);
  expect(screen.queryByText(/Unexpected Application Error/)).toBeNull();
  expect(screen.getByLabelText("Subscription").value).toBe(subscription);
});

test("subscribing from a malformed path corrects the URL", async () => {
  window.history.replaceState(null, "", "/100%");
  await startApp([A]);
  const client = await accept(attempts[0]);
  await click(screen.getByText("Subscribe"));
  expect(client.subscriptions.map((s) => s.pattern)).toEqual(["100%"]);
  expect(window.location.pathname).toBe("/100%25");
  expect(screen.getByLabelText("Subscription").value).toBe("100%");
});

test("the tab title shows the endpoints of the selected server", async () => {
  await startApp([A, { scheme: "ws", endpoints: ["b:80", "c:80"] }]);
  expect(document.title).toBe("Wörterbuch Explorer - a:80");
  await act(async () => servers.selectServer(1));
  await settle();
  expect(document.title).toBe("Wörterbuch Explorer - b:80, c:80");
});

test("the tab title has no suffix without a server", async () => {
  await startApp([]);
  expect(document.title).toBe("Wörterbuch Explorer");
});

test("reconnecting tries the last connected endpoint first", async () => {
  await startApp([{ scheme: "ws", endpoints: ["a:80", "b:80"] }]);
  expect(attempts[0].url).toBe("ws://a:80/ws");
  // a is not reachable, so worterbuch-js falls back to b
  const client = mockClient("ws://b:80/ws");
  await act(async () => attempts[0].resolve(client));
  await settle();

  await act(async () => client.onclose());
  await waitFor(() => expect(attempts).toHaveLength(2), { timeout: 5000 });
  expect(attempts[1].url).toBe("ws://b:80/ws");
}, 10000);

test.each([
  ["@some/key", "/some/key/"],
  ["@@some/key", "/some/key/"],
  ["@some/key/", "/some/key/"],
  ["@50% off", "/50%25%20off/"],
  ["@a/?/b", "/a/%3F/b/"],
  ["@a/#", "/a/%23"],
  ["@$SYS/locks", "/%24SYS/locks/"],
  ["@./child", "/100%25/source/./child/"],
  ["@../other", "/100%25/source/../other/"],
  ["@/example.com", "/example.com/"],
])("the internal link %s points to %s", async (value, path) => {
  await startApp([A]);
  const client = await accept(attempts[0]);
  await click(screen.getByText("Subscribe"));
  await act(async () =>
    client.subscriptions[0].onEvent({
      keyValuePairs: [{ key: "100%/source", value }],
    }),
  );
  const link = screen.getByText(JSON.stringify(value)).closest("a");
  expect(link.getAttribute("href")).toBe(`${path}?autoSubscribe=1`);
});

test("opening an internal link subscribes, switching servers does not", async () => {
  window.history.replaceState(null, "", "/50%25%20off/?autoSubscribe=1");
  await startApp([A, B]);
  const clientA = await accept(attempts[0]);
  expect(clientA.subscriptions.map((s) => s.pattern)).toEqual(["50% off/#"]);

  await act(async () => servers.selectServer(1));
  await settle();
  const clientB = await accept(attempts[1]);
  expect(clientB.subscriptions).toHaveLength(0);
});

test("the about dialog shows the version and all dependency licenses", async () => {
  // works without a server, too
  await startApp([]);
  await click(screen.getByLabelText("Settings"));
  await click(screen.getByText("About"));

  const dialog = await screen.findByRole("dialog", { name: /^About/ });
  expect(within(dialog).getByText(`Version ${packageJson.version}`)).toBeTruthy();

  const react = await within(dialog).findByText(/^react \d/);
  for (const name of Object.keys(packageJson.dependencies)) {
    expect(
      within(dialog).getAllByText((text) => text.startsWith(`${name} `)).length,
    ).toBeGreaterThan(0);
  }
  expect(within(dialog).queryByText(/^vitest /)).toBeNull();

  expect(within(dialog).queryByText(/Permission is hereby granted/)).toBeNull();
  await click(react);
  expect(
    within(dialog).getByText(/Permission is hereby granted/),
  ).toBeTruthy();

  await click(within(dialog).getByText("Close"));
  await waitFor(() => expect(screen.queryByText(/^Version /)).toBeNull());
});
