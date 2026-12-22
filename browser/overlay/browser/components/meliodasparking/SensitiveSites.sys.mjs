import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";

const SENSITIVE_HOSTS = [
  /(^|\.)google\.[a-z.]+$/,
  /(^|\.)(apple|icloud)\.com$/,
  /(^|\.)(microsoftonline|microsoft|live|outlook|office|office365)\.com$/,
  /(^|\.)(facebook|okta|auth0|onelogin|duosecurity)\.com$/,
  /(^|\.)amazon\.[a-z.]+$/,
  /(^|\.)(proton|protonmail|tuta|tutanota|fastmail|hey)\.(me|com)$/,
  /(^|\.)(yahoo|zoho|gmx|aol|yandex)\.[a-z.]+$/,
  /(^|\.)(mail\.ru|web\.de|mailbox\.org|posteo\.de)$/,
  /(^|\.)(bitwarden|1password|lastpass|dashlane|keepersecurity)\.(com|eu|ca)$/,
  /(^|\.)[a-z0-9-]*(bank|banco|banque|sparkasse|creditunion)[a-z0-9-]*\./,
  /\.bank(\.in)?$/,
  /(^|\.)(hdfc|icici|kotak|paytm|phonepe|bhimupi)[a-z0-9-]*\./,
  /(^|\.)(sbi|cred|ing|n26)\.[a-z.]+$/,
  /\.sbi$/,
  /(^|\.)(chase|citi|wellsfargo|capitalone|americanexpress|hsbc|barclays|usaa|schwab|fidelity|vanguard)\./,
  /(^|\.)(lloyds|natwest|santander|monzo|starlingbank|revolut|bbva|bnpparibas)[a-z0-9-]*\./,
  /(^|\.)(paypal|stripe|wise|razorpay|venmo|cash|klarna|skrill|payoneer)\.[a-z.]+$/,
  /(^|\.)(coinbase|binance|kraken|zerodha|groww|robinhood|etrade)\.[a-z.]+$/,
  /^(auth|login|signin|sso|id|identity|accounts?|keycloak|vault|webmail|mail|imap|netbanking|onlinebanking)\./,
];

export function isSensitiveHost(host) {
  const plainHost = host.replace(/^\./, "").toLowerCase();
  const syncSignInHost = URL.parse(SyncSettings.issuerUrl)?.hostname;
  return (
    plainHost === syncSignInHost ||
    SENSITIVE_HOSTS.some(pattern => pattern.test(plainHost))
  );
}
