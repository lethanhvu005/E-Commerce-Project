import { apiFetch, clearTokens, getTokens, saveTokens } from "./client";

const tokenKey = "commerceos_tokens";
const originalFetch = global.fetch;

afterEach(() => {
  clearTokens();
  global.fetch = originalFetch;
});

test("keeps tokens after the tab closes and clears them on logout", () => {
  saveTokens({ access: "access", refresh: "refresh" });
  sessionStorage.clear();
  expect(getTokens()).toEqual({ access: "access", refresh: "refresh" });
  clearTokens();
  expect(getTokens()).toBeNull();
});

function jsonResponse(status, payload) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => payload,
  };
}

test("moves an existing tab session to persistent storage before the tab closes", () => {
  const tokens = { access: "existing-access", refresh: "existing-refresh" };
  sessionStorage.setItem(tokenKey, JSON.stringify(tokens));

  expect(getTokens()).toEqual(tokens);
  expect(sessionStorage.getItem(tokenKey)).toBeNull();
  expect(getTokens()).toEqual(tokens);
});

test("refreshes an expired access token and persists the rotated refresh token", async () => {
  sessionStorage.setItem(tokenKey, JSON.stringify({ access: "old", refresh: "old-refresh" }));
  global.fetch = jest.fn()
    .mockResolvedValueOnce(jsonResponse(401, {}))
    .mockResolvedValueOnce(jsonResponse(200, { access: "new", refresh: "new-refresh" }))
    .mockResolvedValueOnce(jsonResponse(200, { id: 1 }));

  await expect(apiFetch("/accounts/me/")).resolves.toEqual({ id: 1 });
  expect(global.fetch.mock.calls[2][1].headers.get("Authorization")).toBe("Bearer new");
  expect(sessionStorage.getItem(tokenKey)).toBeNull();
  expect(getTokens()).toEqual({ access: "new", refresh: "new-refresh" });
});

test("preserves the session when the refresh service is temporarily unavailable", async () => {
  saveTokens({ access: "old", refresh: "old-refresh" });
  global.fetch = jest.fn()
    .mockResolvedValueOnce(jsonResponse(401, {}))
    .mockResolvedValueOnce(jsonResponse(503, { detail: "Unavailable" }));

  await expect(apiFetch("/accounts/me/")).rejects.toMatchObject({ status: 503 });
  expect(getTokens()?.refresh).toBe("old-refresh");
});
