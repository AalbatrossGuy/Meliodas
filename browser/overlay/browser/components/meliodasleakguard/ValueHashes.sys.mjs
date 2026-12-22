const CryptoHash = Components.Constructor(
  "@mozilla.org/security/hash;1",
  "nsICryptoHash",
  "init"
);

const ALGORITHMS = [
  Ci.nsICryptoHash.MD5,
  Ci.nsICryptoHash.SHA1,
  Ci.nsICryptoHash.SHA256,
  Ci.nsICryptoHash.SHA384,
  Ci.nsICryptoHash.SHA512,
];
const GMAIL_HOSTS = ["gmail.com", "googlemail.com"];
const CALLING_CODES = (
  "1 7 20 27 30 31 32 33 34 36 39 40 41 43 44 45 46 47 48 49 51 52 53 54 55 " +
  "56 57 58 60 61 62 63 64 65 66 81 82 84 86 90 91 92 93 94 95 98 211 212 " +
  "213 216 218 220 221 222 223 224 225 226 227 228 229 230 231 232 233 234 " +
  "235 236 237 238 239 240 241 242 243 244 245 246 248 249 250 251 252 253 " +
  "254 255 256 257 258 260 261 262 263 264 265 266 267 268 269 290 291 297 " +
  "298 299 350 351 352 353 354 355 356 357 358 359 370 371 372 373 374 375 " +
  "376 377 378 380 381 382 383 385 386 387 389 420 421 423 500 501 502 503 " +
  "504 505 506 507 508 509 590 591 592 593 594 595 596 597 598 599 670 672 " +
  "673 674 675 676 677 678 679 680 681 682 683 685 686 687 688 689 690 691 " +
  "692 850 852 853 855 856 880 886 960 961 962 963 964 965 966 967 968 970 " +
  "971 972 973 974 975 976 977 992 993 994 995 996 998"
).split(" ");

const textEncoder = new TextEncoder();

export function hexOf(binary) {
  return [...binary]
    .map(character => character.charCodeAt(0).toString(16).padStart(2, "0"))
    .join("");
}

function digest(algorithm, text) {
  const bytes = textEncoder.encode(text);
  const hash = new CryptoHash(algorithm);
  hash.update(bytes, bytes.length);
  return hexOf(hash.finish(false));
}

function emailForms(value) {
  const typed = value.trim();
  const lower = typed.toLowerCase();
  const [name, host] = lower.split("@");
  if (!GMAIL_HOSTS.includes(host)) {
    return [typed, lower];
  }
  const withoutDots = name.replaceAll(".", "");
  return [
    typed,
    lower,
    `${withoutDots}@${host}`,
    `${withoutDots.split("+")[0]}@${host}`,
  ];
}

function phoneForms(value) {
  const digits = value.replace(/\D/g, "");
  const national = digits.replace(/^0+/, "");
  const international = value.trim().startsWith("+")
    ? []
    : CALLING_CODES.map(code => code + national);
  return [
    value.trim(),
    digits,
    ...[national, ...international].flatMap(form => [form, `+${form}`]),
  ];
}

function formsOf({ kind, value }) {
  switch (kind) {
    case "email":
      return emailForms(value);
    case "phone":
      return phoneForms(value);
    case "card":
      return [value.trim(), value.replace(/\D/g, "")];
    default:
      return [value];
  }
}

export function hashesOf(entry) {
  return new Set(
    [...new Set(formsOf(entry))].flatMap(form =>
      ALGORITHMS.map(algorithm => digest(algorithm, form))
    )
  );
}
