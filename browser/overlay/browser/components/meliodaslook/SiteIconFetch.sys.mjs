import { SITE_ICON_CONTAINER } from "moz-src:///browser/components/meliodasaudit/ConnectionLog.sys.mjs";
import {
  requestRecord,
  textOf,
} from "moz-src:///browser/components/meliodasdownloads/RecordRequest.sys.mjs";
import { pictureFrom } from "moz-src:///browser/components/meliodaslook/SiteIconPicture.sys.mjs";
import {
  iconLinks,
  SHARP_SIZE,
} from "moz-src:///browser/components/meliodaslook/SiteIconLinks.sys.mjs";

const LONGEST_WAIT_MS = 5000;
const MOST_PAGE_BYTES = 512 * 1024;
const MOST_ICON_BYTES = 1024 * 1024;
const CLEAR_SIZE = 32;

function request(address, options) {
  return requestRecord(address, {
    container: SITE_ICON_CONTAINER,
    needsHttps: false,
    timeoutMs: LONGEST_WAIT_MS,
    ...options,
  });
}

function readPage(address) {
  return request(address, {
    accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
    keepsStart: true,
    maxBytes: MOST_PAGE_BYTES,
  });
}

async function readIcon(address) {
  if (address.startsWith("data:")) {
    const response = await fetch(address);
    return pictureFrom(new Uint8Array(await response.arrayBuffer()));
  }
  const record = await request(address, {
    accept: "image/svg+xml,image/*,*/*;q=0.8",
    maxBytes: MOST_ICON_BYTES,
  });
  return record?.isFound && record.bytes.length
    ? pictureFrom(record.bytes)
    : null;
}

async function firstOfSize(addresses, wantedSize) {
  let best = null;
  for (const address of new Set(addresses)) {
    const icon = await readIcon(address).catch(() => null);
    if (icon && icon.size > (best?.size ?? 0)) {
      best = icon;
    }
    if (best?.size >= wantedSize) {
      break;
    }
  }
  return best;
}

function withoutSignIn(address) {
  const url = new URL(address);
  url.username = "";
  url.password = "";
  return url.href;
}

function hostOf(address) {
  return new URL(address).host.replace(/^www\./, "");
}

export async function fetchSiteIcon(favouriteAddress) {
  const address = withoutSignIn(favouriteAddress);
  const page = await readPage(address);
  const typedIcon = new URL("/favicon.ico", address).href;
  if (!page) {
    return firstOfSize([typedIcon], SHARP_SIZE);
  }
  const wasSentElsewhere = hostOf(page.address) !== hostOf(address);
  const ownIcon = wasSentElsewhere
    ? await firstOfSize([typedIcon], CLEAR_SIZE)
    : null;
  if (ownIcon?.size >= CLEAR_SIZE) {
    return ownIcon;
  }
  const links = page.isFound ? iconLinks(textOf(page), page.address) : [];
  const usualPlaces = ["/apple-touch-icon.png", "/favicon.ico"].map(
    path => new URL(path, page.address).href
  );
  return firstOfSize([...links, ...usualPlaces, typedIcon], SHARP_SIZE);
}
