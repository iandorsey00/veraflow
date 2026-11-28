import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { Entry } from "@napi-rs/keyring";
import { OAuth2Client, CodeChallengeMethod } from "google-auth-library";

export const scope = "https://www.googleapis.com/auth/drive.file";

export function desktopClient(text) {
  let installed;
  try {
    ({ installed } = JSON.parse(text));
  } catch {}
  if (
    !installed ||
    typeof installed.client_id !== "string" ||
    !/^[a-zA-Z0-9._-]+\.apps\.googleusercontent\.com$/.test(
      installed.client_id,
    ) ||
    typeof installed.client_secret !== "string" ||
    !/^[a-zA-Z0-9_-]{1,200}$/.test(installed.client_secret)
  )
    throw Error("providerInvalidCredentials");
  // Endpoints and redirects are fixed by the app, never read from the file.
  return {
    clientId: installed.client_id,
    clientSecret: installed.client_secret,
  };
}

export function callback(url, host, expectedState) {
  const request = URL.parse(url, "http://" + host);
  if (
    !request ||
    request.origin !== "http://" + host ||
    request.pathname !== "/oauth/callback" ||
    request.searchParams.getAll("state").length !== 1 ||
    request.searchParams.get("state") !== expectedState
  )
    return null;
  if (request.searchParams.has("error")) return { denied: true };
  const code = request.searchParams.get("code");
  return code && request.searchParams.getAll("code").length === 1
    ? { code }
    : null;
}

function credential(id) {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw Error("providerNotConfigured");
  return new Entry("VeraFlow Google Forms REST", id);
}

export class GoogleOAuth {
  client;
  account;
  pending;
  error;
  constructor({
    entry = credential,
    makeClient = (options) => new OAuth2Client(options),
  } = {}) {
    this.entry = entry;
    this.makeClient = makeClient;
  }
  read(id) {
    try {
      const data = this.entry(id).getPassword();
      if (!data) throw Error("providerNotConfigured");
      return JSON.parse(data);
    } catch (error) {
      throw Error(
        error.message === "providerNotConfigured"
          ? error.message
          : "providerKeyringUnavailable",
      );
    }
  }
  save(id, value) {
    try {
      this.entry(id).setPassword(JSON.stringify(value));
    } catch {
      throw Error("providerKeyringUnavailable");
    }
  }
  configure(id, text) {
    this.save(id, desktopClient(text));
  }
  forget(id) {
    this.disconnect();
    try {
      this.entry(id).deletePassword();
    } catch {
      throw Error("providerKeyringUnavailable");
    }
  }
  disconnect() {
    this.pending?.stop();
    this.pending = undefined;
    this.account = undefined;
    this.client = undefined;
    this.error = undefined;
  }
  async connect(id) {
    this.disconnect();
    const credentials = this.read(id);
    const client = this.makeClient(credentials);
    const { codeVerifier, codeChallenge } =
      await client.generateCodeVerifierAsync();
    const state = randomBytes(32).toString("hex");
    let host;
    let redirect;
    let used = false;
    const server = createServer(async (request, response) => {
      const result =
        request.method === "GET" &&
        request.headers.host === host &&
        callback(request.url, host, state);
      response.setHeader("Cache-Control", "no-store");
      response.setHeader("Referrer-Policy", "no-referrer");
      if (!result || used || this.pending !== pending) {
        response
          .writeHead(400)
          .end("This VeraFlow authorization link is invalid.");
        return;
      }
      used = true;
      try {
        if (result.denied) throw Error("providerAuthRequired");
        const { tokens } = await client.getToken({
          code: result.code,
          codeVerifier,
          redirect_uri: redirect,
        });
        if (this.pending !== pending) throw Error("providerAuthRequired");
        if (
          !tokens.refresh_token ||
          tokens.scope?.split(" ").some((value) => value !== scope)
        )
          throw Error("providerAuthRequired");
        this.save(id, { ...credentials, refreshToken: tokens.refresh_token });
        this.client = client;
        this.account = id;
        client.setCredentials(tokens);
        this.error = undefined;
        response.end(
          "VeraFlow is connected. You can close this tab and return to Workflows.",
        );
      } catch (error) {
        if (this.pending === pending)
          this.error =
            error.message === "providerKeyringUnavailable"
              ? error.message
              : "providerAuthRequired";
        response
          .writeHead(400)
          .end(
            "VeraFlow could not connect. Return to Workflows and try again.",
          );
      } finally {
        stop();
      }
    });
    const timer = setTimeout(() => {
      if (this.pending === pending) this.error = "providerAuthRequired";
      stop();
    }, 300_000);
    timer.unref();
    const stop = () => {
      clearTimeout(timer);
      server.close();
      if (this.pending === pending) this.pending = undefined;
    };
    const pending = { stop };
    this.pending = pending;
    try {
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      host = "127.0.0.1:" + server.address().port;
      redirect = "http://" + host + "/oauth/callback";
      return client.generateAuthUrl({
        redirect_uri: redirect,
        state,
        access_type: "offline",
        prompt: "consent",
        scope: [scope],
        code_challenge: codeChallenge,
        code_challenge_method: CodeChallengeMethod.S256,
      });
    } catch {
      stop();
      throw Error("providerAuthRequired");
    }
  }
  async token(id) {
    if (this.pending) throw Error("providerAuthRequired");
    if (this.error) throw Error(this.error);
    if (this.account !== id || !this.client) {
      const credentials = this.read(id);
      if (!credentials.refreshToken) throw Error("providerAuthRequired");
      this.client = this.makeClient(credentials);
      this.client.setCredentials({ refresh_token: credentials.refreshToken });
      this.account = id;
    }
    try {
      const { token } = await this.client.getAccessToken();
      if (!token) throw Error("providerAuthRequired");
      return token;
    } catch (error) {
      if (
        error.response?.data?.error === "invalid_grant" ||
        error.response?.status === 401 ||
        error.message === "providerAuthRequired"
      ) {
        this.error = "providerAuthRequired";
        throw Error(this.error);
      }
      throw Error("providerUnavailable");
    }
  }
}
