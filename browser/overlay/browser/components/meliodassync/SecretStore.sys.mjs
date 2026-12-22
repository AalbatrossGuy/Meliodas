import { EncryptedFile } from "moz-src:///browser/components/meliodassync/EncryptedFile.sys.mjs";

const secretsFile = new EncryptedFile("meliodas-sync-secrets.json");

let pendingWrite = Promise.resolve();

export const SecretStore = {
  read() {
    return secretsFile.read();
  },

  write(secrets) {
    return secretsFile.write(secrets);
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
    const removeFile = () => secretsFile.remove();
    pendingWrite = pendingWrite.then(removeFile, removeFile);
    return pendingWrite;
  },
};
