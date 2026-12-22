import { readFile, readdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import {
  isMainThread,
  parentPort,
  Worker,
  workerData,
} from "node:worker_threads";

const SHRINK_OPTIONS = {
  parse: { module: true },
  compress: false,
  mangle: false,
  format: {
    ascii_only: true,
    comments: /@lic|webpackIgnore|@vite-ignore/i,
    ecma: 2020,
    semicolons: false,
  },
};

async function shrinkAll({ files, terserPackage }) {
  const { minify } = createRequire(terserPackage)("terser");
  for (const file of files) {
    const source = await readFile(file, "utf8");
    const { code } = await minify({ [file]: source }, SHRINK_OPTIONS);
    await writeFile(file, code);
  }
}

function startWorker(files, terserPackage) {
  const { promise, resolve, reject } = Promise.withResolvers();
  const worker = new Worker(new URL(import.meta.url), {
    workerData: { files, terserPackage },
  });
  worker.once("message", resolve);
  worker.once("error", reject);
  return promise;
}

async function shareOut(folder, terserPackage) {
  const entries = await readdir(folder, {
    recursive: true,
    withFileTypes: true,
  });
  const files = entries
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name));
  const workerCount = Math.max(1, Math.floor(availableParallelism() / 2));
  const shares = Array.from({ length: workerCount }, (_, worker) =>
    files.filter((_file, index) => index % workerCount === worker)
  );
  await Promise.all(shares.map(share => startWorker(share, terserPackage)));
}

if (isMainThread) {
  const [folder, terserPackage] = process.argv.slice(2);
  await shareOut(folder, terserPackage);
} else {
  await shrinkAll(workerData);
  parentPort.postMessage("finished");
}
