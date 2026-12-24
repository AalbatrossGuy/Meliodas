const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AsyncShutdown: "resource://gre/modules/AsyncShutdown.sys.mjs",
  Sqlite: "resource://gre/modules/Sqlite.sys.mjs",
});

const FOLDER_NAME = "meliodas-sync";
const SCHEMA_VERSION = 1;

export function syncFilePath(fileName) {
  return PathUtils.join(PathUtils.profileDir, FOLDER_NAME, fileName);
}

export async function openSyncDatabase(fileName, tables) {
  const path = syncFilePath(fileName);
  await IOUtils.makeDirectory(PathUtils.parent(path));
  const connection = await lazy.Sqlite.openConnection({ path });
  lazy.AsyncShutdown.profileBeforeChange.addBlocker(
    `Meliodas sync: closing ${fileName}`,
    () => connection.close()
  );
  if ((await connection.getSchemaVersion()) < SCHEMA_VERSION) {
    await connection.executeTransaction(async () => {
      for (const table of tables) {
        await connection.execute(table);
      }
      await connection.setSchemaVersion(SCHEMA_VERSION);
    });
  }
  return connection;
}
