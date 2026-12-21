const SECRETS_FILE_NAME = "meliodas-sync-secrets.json";

function secretsPath() {
  return PathUtils.join(PathUtils.profileDir, SECRETS_FILE_NAME);
}

function secretDecoderRing() {
  return Cc["@mozilla.org/security/sdr;1"].getService(
    Ci.nsISecretDecoderRing
  );
}

export const SecretStore = {
  async read() {
    if (!(await IOUtils.exists(secretsPath()))) {
      return {};
    }
    const sealed = await IOUtils.readJSON(secretsPath());
    const names = Object.keys(sealed);
    const values = await secretDecoderRing().asyncDecryptStrings(
      names.map(name => sealed[name])
    );
    return Object.fromEntries(names.map((name, index) => [name, values[index]]));
  },

  async write(secrets) {
    const names = Object.keys(secrets);
    const values = await secretDecoderRing().asyncEncryptStrings(
      names.map(name => secrets[name])
    );
    const sealed = Object.fromEntries(
      names.map((name, index) => [name, values[index]])
    );
    await IOUtils.writeJSON(secretsPath(), sealed, {
      tmpPath: `${secretsPath()}.tmp`,
    });
  },

  async update(changes) {
    await this.write({ ...(await this.read()), ...changes });
  },

  async clear() {
    await IOUtils.remove(secretsPath(), { ignoreAbsent: true });
  },
};
