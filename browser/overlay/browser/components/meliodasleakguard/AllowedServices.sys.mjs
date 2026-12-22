const PAYMENT_KINDS = ["email", "phone", "card"];
const SIGN_IN_KINDS = ["email"];

const PAYMENT_ENDPOINTS = [
  /^(api|js|hooks|checkout|payments|merchant-ui-api)\.stripe\.com\//,
  /^([\w-]+\.)?link\.com\//,
  /^(www|fastlane)\.paypal\.com\//,
  /^(www\.)?venmo\.com\//,
  /^api\.braintreegateway\.com\//,
  /^[\w.-]+\.braintree-api\.com\//,
  /^([\w-]+\.)*klarna\.com\//,
  /^checkoutshopper-[\w-]+(\.cdn)?\.adyen\.com\//,
  /^pci-connect\.squareup\.com\//,
  /^([\w-]+\.)?api\.checkout\.com\//,
  /^shop\.app\//,
  /^pay\.shopify\.com\//,
  /^api\.razorpay\.com\//,
  /^secure\.paytmpayments\.com\//,
];

const SIGN_IN_ENDPOINTS = [
  /^identitytoolkit\.googleapis\.com\//,
  /^accounts\.google\.com\//,
  /^cognito-idp(-fips)?\.[\w-]+\.amazonaws\.com\//,
  /^login\.microsoftonline\.com\//,
  /^[\w-]+\.(b2clogin|ciamlogin)\.com\//,
  /^(api|test)\.stytch\.com\//,
  /^api\.workos\.com\//,
  /^[\w-]+\.supabase\.co\/auth\/v1\//,
  /^[\w.-]+\.auth0\.com\/(co|oauth|passwordless|dbconnections|u)\//,
  /^[\w-]+\.okta(-emea)?\.com\/(api\/v1\/authn|idp\/idx|oauth2)\b/,
];

export function isAllowedService(uri, kind) {
  const address = uri.asciiHost + uri.filePath;
  const reaches = endpoint => endpoint.test(address);
  return (
    (PAYMENT_KINDS.includes(kind) && PAYMENT_ENDPOINTS.some(reaches)) ||
    (SIGN_IN_KINDS.includes(kind) && SIGN_IN_ENDPOINTS.some(reaches))
  );
}
