import { element, linkButton, resultLine } from "./elements.mjs";
import { hasLocation } from "./photo-check.mjs";

const TRACKERS = [
  "https://bat.bing.com/bat.js",
  "https://static.hotjar.com/c/hotjar-1.js",
  "https://www.clarity.ms/tag/test",
  "https://static.cloudflareinsights.com/beacon.min.js",
];
const OTHER_COMPANY = "https://example.com/collect";
const newTab = { target: "_blank" };

async function reaches(address, options = {}) {
  try {
    await fetch(address, { mode: "no-cors", cache: "no-store", ...options });
    return true;
  } catch {
    return false;
  }
}

function button(label, onclick) {
  return element("button", { type: "button", onclick }, label);
}

function trackers() {
  const { line, say } = resultLine();
  const run = async () => {
    say("Trying…");
    const outcomes = await Promise.all(TRACKERS.map(each => reaches(each)));
    const through = TRACKERS.filter((_, index) => outcomes[index]);
    const names = through.map(address => new URL(address).host).join(", ");
    say(
      through.length ? `Got through: ${names}` : "All 4 trackers were stopped",
      through.length ? "bad" : "good"
    );
  };
  return [button("Load 4 real trackers", run), line];
}

function adBox() {
  const ad = element(
    "div",
    { className: "ad-wrapper google-ads", id: "ad-box" },
    "Pretend ad: you should not see this box"
  );
  ad.style.cssText = "display:block;padding:12px;border:2px dashed;height:50px";
  return [ad, element("p", { className: "result" }, "The ad box sits above this line.")];
}

async function sha256(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

function typedEmail() {
  const { line, say } = resultLine();
  const field = element("input", {
    type: "email",
    placeholder: "mira.tester@mailbox.example",
    autocomplete: "off",
  });
  field.setAttribute("aria-label", "A made-up email");
  const send = async makeBody => {
    if (!field.value.includes("@")) {
      say("Type a made-up email first");
      return;
    }
    const body = await makeBody(field.value);
    const arrived = await reaches(OTHER_COMPANY, { method: "POST", body });
    say(
      arrived ? "It went to example.com" : "It was stopped",
      arrived ? "bad" : "good"
    );
  };
  return [
    field,
    button("Send it to example.com", () => send(email => email)),
    button("Send it scrambled", () => send(sha256)),
    button("Send something else", async () => {
      const arrived = await reaches(OTHER_COMPANY, {
        method: "POST",
        body: "nothing typed",
      });
      say(arrived ? "Harmless text arrived, as it should" : "It was stopped");
    }),
    line,
  ];
}

function permissions() {
  const { line, say } = resultLine();
  const ask = {
    Location: () =>
      new Promise((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject)
      ),
    Notifications: async () => {
      if ((await Notification.requestPermission()) !== "granted") {
        throw new Error("Not allowed");
      }
      new Notification("Meliodas test site", { body: "It works" });
    },
    "Camera and microphone": async () => {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: true,
      });
      stream.getTracks().forEach(track => track.stop());
    },
  };
  const buttons = Object.entries(ask).map(([name, request]) =>
    button(name, () =>
      request().then(
        () => say(`${name}: allowed`, "good"),
        ({ message }) => say(`${name}: ${message || "blocked"}`)
      )
    )
  );
  return [...buttons, line];
}

function longText() {
  const field = element("textarea", { name: "message", rows: 4 });
  field.setAttribute("aria-label", "Your message");
  return [field];
}

function hiddenField() {
  const section = element("div", {}, "The hidden question is somewhere here.");
  const hidden = element("input", { name: "age", required: true });
  hidden.setAttribute("aria-label", "Your age");
  hidden.style.display = "none";
  section.append(hidden);
  const form = element(
    "form",
    { method: "post", action: "/form" },
    section,
    element("button", {}, "Send")
  );
  return [form];
}

function blockedPaste() {
  const field = element("input", {
    placeholder: "Paste here",
    autocomplete: "off",
    onpaste: event => event.preventDefault(),
  });
  field.setAttribute("aria-label", "A box that blocks pasting");
  return [field];
}

function shortField() {
  const field = element("input", {
    maxLength: 16,
    placeholder: "Room for 16 characters",
    autocomplete: "off",
  });
  field.setAttribute("aria-label", "A short box");
  const copy = button("Copy 24 characters", () =>
    navigator.clipboard.writeText("abcdefghijklmnopqrstuvwx")
  );
  return [copy, field];
}

function photo() {
  const { line, say } = resultLine();
  const picker = element("input", {
    type: "file",
    accept: "image/*",
    onchange: async () => {
      const [file] = picker.files;
      if (!file) {
        return;
      }
      const found = hasLocation(await file.arrayBuffer());
      say(
        found
          ? `The site can read where ${file.name} was taken`
          : `No location in ${file.name}`,
        found ? "bad" : "good"
      );
    },
  });
  picker.setAttribute("aria-label", "Choose a photo");
  return [
    linkButton("Get the sample photo", "/photo-with-place.jpg", {
      download: "photo-with-place.jpg",
    }),
    picker,
    line,
  ];
}

function anyFile() {
  const { line, say } = resultLine();
  const picker = element("input", {
    type: "file",
    multiple: true,
    onchange: () => {
      const names = Array.from(picker.files, ({ name }) => name);
      say(names.length ? `Chosen: ${names.join(", ")}` : "Nothing chosen");
    },
  });
  picker.setAttribute("aria-label", "Choose files");
  return [picker, line];
}

function passkey() {
  const { line, say } = resultLine();
  const challenge = () => crypto.getRandomValues(new Uint8Array(32));
  const attempt = async (name, request) => {
    try {
      await request();
      say(`${name} worked`, "good");
    } catch ({ message }) {
      say(`${name} did not work: ${message}`, "bad");
    }
  };
  const create = () =>
    navigator.credentials.create({
      publicKey: {
        challenge: challenge(),
        rp: { name: "Meliodas test site" },
        user: {
          id: challenge(),
          name: "mira.tester@mailbox.example",
          displayName: "Mira Tester",
        },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: { residentKey: "required" },
      },
    });
  const use = () =>
    navigator.credentials.get({ publicKey: { challenge: challenge() } });
  return [
    button("Make a passkey", () => attempt("Making a passkey", create)),
    button("Sign in with it", () => attempt("Signing in", use)),
    line,
  ];
}

function codeBlock() {
  const code = element(
    "code",
    { className: "language-javascript" },
    'const bees = ["Ada", "Bo"];\nfor (const bee of bees) {\n  console.log(`${bee} is dancing`);\n}'
  );
  return [
    element("pre", {}, code),
    linkButton("Open a raw file", "/sample.json", newTab),
  ];
}

const page = (label, address) => () => [linkButton(label, address, newTab)];

export const LIVE_TESTS = {
  trackers,
  adBox,
  typedEmail,
  permissions,
  longText,
  hiddenField,
  blockedPaste,
  shortField,
  photo,
  anyFile,
  passkey,
  codeBlock,
  brokenMenu: page("Open the broken page", "/broken-menu"),
  disguised: page("Open the lying page", "/disguised"),
  cleanLink: page(
    "Open a link with a tracking tag",
    "https://example.com/?fbclid=test-tag&color=green"
  ),
  notSecure: page("Open a page without encryption", "http://http.badssl.com/"),
  signIn: page("Open the test sign-in", "/sign-in"),
  damagedFile: page("Download the damaged file", "/files/damaged-tool-2.0.zip"),
  changingFile: page(
    "Download the changing file",
    "/files/changing-tool-1.0.zip"
  ),
  gitHubFile: page(
    "Download a real file from GitHub (9 MB)",
    "https://github.com/github/github-mcp-server/releases/download/v2.4.2/github-mcp-server_Linux_arm64.tar.gz"
  ),
  receipt: page("Open the receipt", "/receipt"),
  article: page("Open the article", "/article"),
  gonePage: page("Open a page that is gone", "/old-page"),
  letter: page("Open the letter", "/letter"),
};
