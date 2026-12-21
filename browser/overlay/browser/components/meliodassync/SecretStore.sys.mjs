const SECRETS_FILE_NAME = "meliodas-sync-secrets.json";

function secretsPath() {
  return PathUtils.join(PathUtils.profileDir, SECRETS_FILE_NAME);
}

function secretDecoderRing() {
  return Cc["@mozilla.org/security/sdr;1"].getService(
    Ci.nsISecretDecoderRing
  );
}

let pendingWrite = Promise.resolve();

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

  update(changes) {
    const applyChanges = async () => {
      const secrets = { ...(await this.read()), ...changes };
      for (const [name, value] of Object.entries(secrets)) {
        if (value === undefined) {
          delete secrets[name];
        }
      }
      await this.write(secrets);
    };
    pendingWrite = pendingWrite.then(applyChanges, applyChanges);
    return pendingWrite;
  },

  clear() {
    const removeFile = () => IOUtils.remove(secretsPath(), { ignoreAbsent: true });
    pendingWrite = pendingWrite.then(removeFile, removeFile);
    return pendingWrite;
  },
};
