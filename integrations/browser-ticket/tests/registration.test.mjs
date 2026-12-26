import assert from "node:assert/strict";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { test } from "node:test";
import {
  development,
  registerDevelopmentHost,
} from "../native/register-macos.mjs";

test("the fixture registers its exact Chrome origin in an isolated profile", async (t) => {
  const scratch = await mkdtemp(
    resolve(await realpath(tmpdir()), "vf-manifest-"),
  );
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const helper = resolve(scratch, "veraflow-ticket-host");
  await writeFile(helper, "fictional helper for registration tests\n");
  await chmod(helper, 0o700);

  await assert.rejects(
    registerDevelopmentHost(resolve(scratch, "ordinary-profile"), helper),
    /dedicated/u,
  );
  const profile = resolve(scratch, "chrome-native-review");
  const registration = await registerDevelopmentHost(profile, helper);
  assert.equal(
    registration.path,
    resolve(profile, "NativeMessagingHosts", `${development.host}.json`),
  );
  const original = await readFile(registration.path, "utf8");
  assert.deepEqual(JSON.parse(original), {
    name: development.host,
    description: "VeraFlow fictional ticket development connection",
    path: helper,
    type: "stdio",
    allowed_origins: [`chrome-extension://${development.extensionId}/`],
  });
  assert.equal((await stat(registration.path)).mode & 0o777, 0o600);

  await assert.rejects(registerDevelopmentHost(profile, helper), {
    code: "EEXIST",
  });
  assert.equal(await readFile(registration.path, "utf8"), original);
  await registration.remove();
  await assert.rejects(stat(registration.path), { code: "ENOENT" });

  const second = await registerDevelopmentHost(profile, helper);
  const replacement = resolve(scratch, "different-host.json");
  await writeFile(replacement, "another registration");
  await rename(replacement, second.path);
  await second.remove();
  assert.equal(await readFile(second.path, "utf8"), "another registration");
});
