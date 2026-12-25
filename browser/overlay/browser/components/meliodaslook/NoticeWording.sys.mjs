import { noticeText } from "moz-src:///browser/components/meliodaslook/Notices.sys.mjs";

const TEXTS = "browser/meliodasNotices.ftl";

const searchSettings = win => win.openPreferences("paneSearch");
const openBlockedPopup = win =>
  win.gBrowser.selectedBrowser.popupAndRedirectBlocker.unblockAllPopups();

const POPUP_MENU = "popup-warning-button";
const NEVER_ALLOW = "protocolhandler-never-allow-button";
const MAIL_YES = "protocolhandler-mailto-os-handler-yes-button";
const MAIL_NO = "protocolhandler-mailto-os-handler-no-button";
const HANG_STOP = "process-hang-stop-button";
const REFRESH = "refresh-profile-infobar-button";

const slowPage = text => ({
  text,
  icon: "slow",
  tone: "warning",
  buttons: { [HANG_STOP]: { text: "stop-page" } },
});
const dangerousSite = reportButton => ({
  text: "dangerous",
  icon: "warning",
  tone: "critical",
  buttons: {
    "safebrowsing-get-me-out-of-here-button": { text: "leave-site" },
    [reportButton]: { text: "report-mistake", isRare: true },
  },
});
const speech = text => ({
  text,
  icon: "sound",
  tone: "warning",
  buttons: {
    "speech-dispatcher-dismiss-button": { text: "hide-for-good" },
  },
});
const video = (text, tone = "warning") => ({
  text,
  icon: "video",
  tone,
  buttons: {
    "decoder-doctor-report-issue-button": { text: "report-site", isRare: true },
  },
});
const fileWindow = (text, tone) => ({
  text,
  icon: "file",
  tone,
  facts: ({ path }) =>
    path ? { folder: PathUtils.filename(PathUtils.parent(path)) } : {},
  buttons: { "file-picker-crashed-show-in-folder": { text: "show-in-folder" } },
});
const blockedWindows = (text, button) => ({
  text,
  icon: "popup",
  buttons: { [POPUP_MENU]: { text: button } },
});
const MANY_POPUPS = blockedWindows("popups", "choose-popups");
const ONE_POPUP = {
  text: "popup",
  icon: "popup",
  added: [{ text: "open-it", act: openBlockedPopup }],
  buttons: { [POPUP_MENU]: { isRare: true } },
};
const redirect = ({ popupCount }) =>
  popupCount
    ? blockedWindows("popup-and-redirect", "show-them")
    : blockedWindows("redirect", "show-it");

const WORDINGS = {
  RESTORE_SESSION_STARTUP_INFOBAR: {
    text: "restore-tabs",
    icon: "tabs",
    buttons: {
      "restore-session-startup-suggestion-button": {
        text: "open-tabs",
        act: win => win.SessionStore.restoreLastSession(),
      },
    },
  },
  REFRESH_UNUSED_PROFILE_INFOBAR: {
    text: "long-away",
    icon: "info",
    buttons: { [REFRESH]: { text: "clean-up" } },
  },
  REFRESH_REINSTALLED_PROFILE_INFOBAR: {
    text: "installed-again",
    icon: "info",
    buttons: { [REFRESH]: { text: "clean-up" } },
  },
  "process-hang-selected-tab-message": slowPage("slow-page"),
  "process-hang-nonspecific-tab-message": slowPage("slow-some-page"),
  "process-hang-specific-tab-message": slowPage("slow-other-page"),
  "process-hang-addon-message": {
    ...slowPage("slow-extension"),
    buttons: { [HANG_STOP]: { text: "stop-extension" } },
  },
  "storage-pressure-notification": {
    text: "disk-full",
    icon: "disk",
    tone: "warning",
    buttons: { "space-alert-over-5gb-settings-button": { text: "clear-data" } },
  },
  "places-locked-prompt": {
    text: "bookmarks-locked",
    icon: "warning",
    tone: "warning",
  },
  "unsigned-addons-disabled-message": {
    text: "extension-off",
    icon: "extension",
    tone: "warning",
    buttons: {
      "unsigned-addons-disabled-learn-more": { text: "see-extensions" },
    },
  },
  "removed-search-engine-message2": {
    text: "engine-gone",
    icon: "search",
    buttons: {
      "remove-search-engine-button": {
        text: "choose-engine",
        act: searchSettings,
      },
    },
  },
  "reset-search-settings-message": {
    text: "engine-reset",
    icon: "search",
    buttons: {
      "reset-search-settings-button": {
        text: "choose-engine",
        act: searchSettings,
      },
    },
  },
  "remote-control-connected-banner-message": {
    text: "controlled",
    icon: "remote",
    tone: "critical",
    buttons: {
      "remote-control-connected-banner-disconnect-button": {
        text: "disconnect",
      },
    },
  },
  "remote-control-dynamic-start-banner-message": {
    text: "remote-on",
    icon: "remote",
    tone: "warning",
    buttons: {
      "remote-control-dynamic-start-banner-stop-button": { text: "turn-off" },
      "remote-control-dynamic-start-banner-disable-button": {
        text: "turn-off-for-good",
        isRare: true,
      },
    },
  },
  "remote-control-dynamic-start-banner-stopped-message": {
    text: "remote-off",
    icon: "remote",
  },
  "remote-control-dynamic-start-banner-disabled-message": {
    text: "remote-off-for-good",
    icon: "remote",
  },
  "popup-warning-message": ({ popupCount }) =>
    popupCount === 1 ? ONE_POPUP : MANY_POPUPS,
  "popup-warning-exceeded-message": MANY_POPUPS,
  "popup-warning-exceeded-with-redirect-message": redirect,
  "redirect-warning-with-popup-message": redirect,
  "refresh-blocked-refresh-label": {
    text: "wants-reload",
    icon: "reload",
    buttons: { "refresh-blocked-allow": { text: "allow" } },
  },
  "refresh-blocked-redirect-label": {
    text: "wants-redirect",
    icon: "link",
    buttons: { "refresh-blocked-allow": { text: "allow" } },
  },
  "protocolhandler-add-handler-message": {
    text: "link-handler",
    icon: "link",
    buttons: {
      "protocolhandler-add-handler-button": { text: "use-site" },
      [NEVER_ALLOW]: { text: "never-ask", isRare: true },
    },
  },
  "protocolhandler-mailto-handler-set": {
    text: "mail-handler",
    icon: "link",
    buttons: {
      [MAIL_YES]: { text: "use-mail-site" },
      [MAIL_NO]: null,
      [NEVER_ALLOW]: { text: "never-ask", isRare: true },
    },
  },
  "protocolhandler-mailto-handler-confirm": {
    text: "mail-handler-set",
    icon: "link",
    buttons: { [MAIL_YES]: null, [MAIL_NO]: null, [NEVER_ALLOW]: null },
  },
  "captive-portal-info-message": {
    text: "network-sign-in",
    icon: "network",
    tone: "warning",
    buttons: {
      "captive-portal-show-login-page-button": { text: "sign-in-page" },
    },
  },
  "keyword-uri-fixup-message": {
    text: "did-you-mean",
    icon: "search",
    facts: ({ hostName }) => ({ name: new URL(hostName).host }),
    buttons: { "keyword-uri-fixup-go-to-button": { text: "go-to" } },
  },
  "reduced-protection-infobar-message": {
    text: "page-broken",
    icon: "shield",
    buttons: {
      "reduced-protection-infobar-reload-button": { text: "reload" },
      "reduced-protection-infobar-never-show-button": {
        text: "stop-asking",
        isRare: true,
      },
    },
  },
  "safebrowsing-reported-attack-site-message": dangerousSite(
    "safebrowsing-not-an-attack-site-button"
  ),
  "safebrowsing-deceptive-site-message": dangerousSite(
    "safebrowsing-not-a-deceptive-site-button"
  ),
  "safebrowsing-reported-unwanted-site-message": dangerousSite(""),
  "safebrowsing-reported-harmful-site-message": dangerousSite(""),
  "eme-notifications-drm-content-disabled-message": {
    text: "drm-off",
    icon: "video",
    buttons: {
      "eme-notifications-drm-content-disabled-button": { text: "turn-on" },
    },
  },
  "eme-notifications-drm-content-cdm-installing-message": {
    text: "drm-installing",
    icon: "video",
  },
  "plugin-crashed-notification-message": {
    text: "video-part-crashed",
    icon: "video",
    tone: "warning",
    buttons: { "plugin-crashed-notification-reload-button": { text: "reload" } },
  },
  "decoder-doctor-no-codecs-linux-message": video("codecs-missing"),
  "decoder-doctor-unsupported-libavcodec-message": video("codecs-old"),
  "decoder-doctor-no-hw-acceleration-message": video("media-pack", "info"),
  "decoder-doctor-no-pulse-audio-message": {
    ...video("no-sound"),
    icon: "sound",
  },
  "decoder-doctor-decode-error-message": video("video-damaged"),
  "decoder-doctor-decode-warning-message": video("video-damaged"),
  "speech-dispatcher-missing-symbol": speech("speech-broken"),
  "speech-dispatcher-open-fail": speech("speech-closed"),
  "speech-dispatcher-no-voices": speech("speech-no-voices"),
  "file-picker-crashed-open": fileWindow("file-not-opened", "warning"),
  "file-picker-failed-open": fileWindow("file-not-opened", "warning"),
  "file-picker-crashed-save-somewhere": fileWindow(
    "file-window-saved",
    "warning"
  ),
  "file-picker-failed-save-somewhere": fileWindow(
    "file-window-saved",
    "warning"
  ),
  "file-picker-crashed-save-nowhere": fileWindow("file-not-saved", "critical"),
  "file-picker-failed-save-nowhere": fileWindow("file-not-saved", "critical"),
  "filepicker-blocked-infobar": fileWindow("files-blocked", "warning"),
};

function pageWithoutHost() {
  return noticeText(TEXTS, "notice-this-page").title;
}

function currentHost(win) {
  try {
    const { displayHost } = win.gBrowser.selectedBrowser.currentURI;
    return displayHost || pageWithoutHost();
  } catch {
    return pageWithoutHost();
  }
}

function buttonText(id, facts) {
  return noticeText(TEXTS, `notice-button-${id}`, facts).title;
}

function ownButton({ text, act, isRare = false }, given, notice, facts) {
  const { documentGlobal: win } = notice;
  const { "l10n-id": _id, "l10n-args": _args, ...kept } = given;
  return {
    ...kept,
    isRare,
    label: text ? buttonText(text, facts) : "",
    ...(act && {
      callback: () => {
        act(win);
        return false;
      },
    }),
  };
}

export const NoticeWording = {
  textOf(id, facts) {
    return noticeText(TEXTS, `notice-${id}`, facts);
  },

  buttonText,

  find(notice, label) {
    const entry =
      WORDINGS[label?.["l10n-id"]] ?? WORDINGS[notice.getAttribute("value")];
    const given = label?.["l10n-args"] ?? {};
    const wording = typeof entry === "function" ? entry(given) : entry;
    return (
      wording && {
        ...wording,
        details: {
          host: currentHost(notice.documentGlobal),
          ...given,
          ...wording.facts?.(given),
        },
      }
    );
  },

  has(type) {
    return type in WORDINGS;
  },

  buttons({ buttons = {}, added = [], details }, given, notice) {
    const reworded = given.flatMap(button => {
      const own = buttons[button["l10n-id"]];
      if (own === null || "supportPage" in button || button.link) {
        return [];
      }
      return own ? [ownButton(own, button, notice, details)] : [button];
    });
    return [
      ...added.map(button => ownButton(button, {}, notice, details)),
      ...reworded,
    ];
  },
};
