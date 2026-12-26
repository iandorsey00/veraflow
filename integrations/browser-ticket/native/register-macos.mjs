import {
  access,
  link,
  lstat,
  mkdir,
  open,
  realpath,
  rm,
} from "node:fs/promises";
import { constants } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

export const development = JSON.parse(
  await readFile(new URL("./development.json", import.meta.url), "utf8"),
);

export async function registerDevelopmentHost(profileDirectory, helper) {
  const requested = resolve(profileDirectory);
  if (!basename(requested).startsWith("chrome-native-"))
    throw Error(
      "Use a dedicated chrome-native-* development profile directory.",
    );
  await mkdir(requested, { recursive: true, mode: 0o700 });
  const directory = await realpath(requested);
  if (directory !== requested)
    throw Error("Use a real development profile directory without symlinks.");
  const executable = await realpath(helper);
  await access(executable, constants.X_OK);
  const folder = join(directory, "NativeMessagingHosts");
  await mkdir(folder, { recursive: true, mode: 0o700 });
  if ((await realpath(folder)) !== folder)
    throw Error("Use a real development host directory.");
  const manifest = join(folder, `${development.host}.json`);
  const temporary = join(folder, `.${development.host}.${randomUUID()}.json`);
  const contents =
    JSON.stringify(
      {
        name: development.host,
        description: "VeraFlow fictional ticket development connection",
        path: executable,
        type: "stdio",
        allowed_origins: [`chrome-extension://${development.extensionId}/`],
      },
      null,
      2,
    ) + "\n";
  let registration;
  const file = await open(temporary, "wx", 0o600);
  try {
    await file.writeFile(contents);
    registration = await file.stat();
    // Linking a complete file makes installation atomic without replacing an
    // existing host registration, including a dangling symlink.
    await link(temporary, manifest);
  } finally {
    try {
      await file.close();
    } finally {
      await rm(temporary, { force: true });
    }
  }
  return {
    path: manifest,
    async remove() {
      if ((await realpath(folder).catch(() => null)) !== folder) return;
      let current;
      try {
        current = await lstat(manifest);
      } catch (error) {
        if (error?.code === "ENOENT") return;
        throw error;
      }
      if (
        current.isFile() &&
        current.dev === registration.dev &&
        current.ino === registration.ino &&
        current.size === registration.size &&
        (await readFile(manifest, "utf8")) === contents
      ) {
        await rm(manifest);
      }
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , profile, helper] = process.argv;
  if (!profile || !helper)
    throw Error("Usage: node register-macos.mjs PROFILE_DIR HOST_BINARY");
  process.stdout.write(
    (await registerDevelopmentHost(profile, helper)).path + "\n",
  );
}
