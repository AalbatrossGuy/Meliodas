const DOMAINS_BY_COMPANY = {
  Google:
    "google.com google-analytics.com googletagmanager.com googletagservices.com doubleclick.net googlesyndication.com googleadservices.com googleapis.com gstatic.com youtube.com ytimg.com admob.com app-measurement.com 2mdn.net adservice.google.com",
  Meta: "facebook.com facebook.net fbcdn.net instagram.com whatsapp.com atdmt.com",
  Amazon: "amazon.com amazon-adsystem.com amazonpay.com",
  Microsoft:
    "microsoft.com clarity.ms bing.com msn.com linkedin.com licdn.com msads.net",
  Adobe:
    "adobe.com adobedtm.com omtrdc.net demdex.net 2o7.net everesttech.net typekit.net",
  ByteDance: "tiktok.com tiktokcdn.com byteoversea.com ibytedtos.com",
  X: "twitter.com x.com ads-twitter.com twimg.com t.co",
  Snap: "snapchat.com sc-static.net",
  Pinterest: "pinterest.com pinimg.com",
  Reddit: "reddit.com redditstatic.com redditmedia.com",
  Yahoo: "yahoo.com yimg.com advertising.com",
  Yandex: "yandex.ru yandex.net",
  Baidu: "baidu.com bdstatic.com",
  Oracle: "bluekai.com bkrtx.com addthis.com moatads.com",
  Salesforce: "salesforce.com pardot.com krxd.net exacttarget.com",
  Criteo: "criteo.com criteo.net",
  Taboola: "taboola.com",
  Outbrain: "outbrain.com outbrainimg.com",
  "The Trade Desk": "adsrvr.org",
  Magnite: "rubiconproject.com",
  PubMatic: "pubmatic.com",
  OpenX: "openx.net",
  Xandr: "adnxs.com",
  "Index Exchange": "casalemedia.com indexww.com",
  Quantcast: "quantserve.com quantcount.com",
  Comscore: "scorecardresearch.com",
  Nielsen: "imrworldwide.com",
  Hotjar: "hotjar.com hotjar.io",
  Segment: "segment.com segment.io",
  Mixpanel: "mixpanel.com mxpnl.com",
  Amplitude: "amplitude.com",
  "New Relic": "newrelic.com nr-data.net",
  Datadog: "datadoghq.com browser-intake-datadoghq.com datadoghq-browser-agent.com",
  Sentry: "sentry.io sentry-cdn.com",
  Cloudflare: "cloudflareinsights.com",
  HubSpot: "hubspot.com hs-analytics.net hs-scripts.com hsadspixel.net",
  Intercom: "intercom.io intercomcdn.com",
  Optimizely: "optimizely.com",
  FullStory: "fullstory.com",
  "Crazy Egg": "crazyegg.com",
  Chartbeat: "chartbeat.com chartbeat.net",
  "Lotame": "crwdcntrl.net",
  LiveRamp: "rlcdn.com",
  MediaMath: "mathtag.com",
  Sovrn: "lijit.com",
  TripleLift: "3lift.com",
  AppLovin: "applovin.com",
  Unity: "unity3d.com unityads.co",
  Branch: "branch.io app.link",
  AppsFlyer: "appsflyer.com",
  Adjust: "adjust.com",
  OneTrust: "onetrust.com cookielaw.org",
};

export const OTHER_COMPANIES = "other";

const companyByDomain = new Map(
  Object.entries(DOMAINS_BY_COMPANY).flatMap(([company, domains]) =>
    domains.split(" ").map(domain => [domain, company])
  )
);

export function companyOf(baseDomain) {
  return companyByDomain.get(baseDomain) ?? OTHER_COMPANIES;
}
