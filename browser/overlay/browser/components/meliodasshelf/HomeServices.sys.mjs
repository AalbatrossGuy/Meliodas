import { ShelfStore } from "moz-src:///browser/components/meliodasshelf/ShelfStore.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  GiteaClient:
    "moz-src:///browser/components/meliodaseditor/GiteaClient.sys.mjs",
  PaperworkStore:
    "moz-src:///browser/components/meliodaspaperwork/PaperworkStore.sys.mjs",
});

async function connectedOrigins() {
  await Promise.allSettled([
    ShelfStore.init(),
    lazy.PaperworkStore.init(),
    lazy.GiteaClient.init(),
  ]);
  const addresses = [
    ...ShelfStore.addresses(),
    lazy.PaperworkStore.connection?.address,
    lazy.GiteaClient.connection?.address,
  ];
  return new Set(
    addresses.map(address => URL.parse(address ?? "")?.origin).filter(Boolean)
  );
}

export async function isHomeService(principals) {
  const origins = await connectedOrigins();
  return principals.every(principal => origins.has(principal.originNoSuffix));
}
