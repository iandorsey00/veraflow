import assert from "node:assert/strict";
import { test } from "node:test";
import { GoogleOAuth, callback, desktopClient, scope } from "./oauth.mjs";

const config = JSON.stringify({
  installed: {
    client_id: "fictional.apps.googleusercontent.com",
    client_secret: "fictional_secret",
    token_uri: "https://example.invalid",
  },
});
const key = "fixture";

test("Desktop configuration ignores supplied endpoints and callback requires one matching state and code", () => {
  assert.deepEqual(desktopClient(config), {
    clientId: "fictional.apps.googleusercontent.com",
    clientSecret: "fictional_secret",
  });
  assert.throws(
    () => desktopClient('{"web":{}}'),
    /providerInvalidCredentials/,
  );
  assert.equal(
    callback("/oauth/callback?state=x&state=y&code=z", "127.0.0.1:1", "x"),
    null,
  );
  assert.equal(
    callback("/oauth/callback?state=wrong&code=z", "127.0.0.1:1", "x"),
    null,
  );
  assert.equal(
    callback(
      "https://example.invalid/oauth/callback?state=x&code=z",
      "127.0.0.1:1",
      "x",
    ),
    null,
  );
  assert.deepEqual(
    callback("/oauth/callback?state=x&code=z", "127.0.0.1:1", "x"),
    { code: "z" },
  );
});

test("loopback authorization uses PKCE, writes to the keyring, and refreshes after restart", async (t) => {
  let secret;
  let expired = false;
  const entry = () => ({
    getPassword: () => secret,
    setPassword: (value) => {
      secret = value;
    },
    deletePassword: () => {
      secret = undefined;
    },
  });
  class FakeClient {
    async generateCodeVerifierAsync() {
      return { codeVerifier: "verifier", codeChallenge: "challenge" };
    }
    generateAuthUrl(options) {
      assert.equal(options.code_challenge, "challenge");
      assert.equal(options.code_challenge_method, "S256");
      assert.deepEqual(options.scope, [scope]);
      assert.equal(options.access_type, "offline");
      return options.redirect_uri + "?state=" + options.state;
    }
    async getToken(options) {
      assert.equal(options.codeVerifier, "verifier");
      assert.equal(options.code, "mock-authorized");
      return { tokens: { refresh_token: "fictional-refresh", scope } };
    }
    setCredentials(value) {
      this.state = value;
    }
    async getAccessToken() {
      assert.equal(this.state.refresh_token, "fictional-refresh");
      if (expired)
        throw Object.assign(Error("private credential detail"), {
          response: { data: { error: "invalid_grant" } },
        });
      return { token: "fictional-access" };
    }
  }
  const client = () => new FakeClient();
  const oauth = new GoogleOAuth({ entry, makeClient: client });
  t.after(() => oauth.disconnect());
  oauth.configure(key, config);
  const url = new URL(await oauth.connect(key));
  const wrong = new URL(url);
  wrong.searchParams.set("state", "wrong");
  wrong.searchParams.set("code", "mock-authorized");
  assert.equal((await fetch(wrong)).status, 400);
  assert.equal(JSON.parse(secret).refreshToken, undefined);
  url.searchParams.set("code", "mock-authorized");
  assert.equal((await fetch(url)).status, 200);
  assert.equal(JSON.parse(secret).refreshToken, "fictional-refresh");
  const restarted = new GoogleOAuth({ entry, makeClient: client });
  assert.equal(await restarted.token(key), "fictional-access");
  expired = true;
  await assert.rejects(restarted.token(key), {
    message: "providerAuthRequired",
  });
  restarted.forget(key);
  assert.equal(secret, undefined);
});
