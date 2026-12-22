import { PageRestorer } from "moz-src:///browser/components/meliodasparking/PageRestorer.sys.mjs";
import { pageLosses } from "moz-src:///browser/components/meliodasparking/PageLosses.sys.mjs";
import { withinBudget } from "moz-src:///browser/components/meliodasparking/StorageBudget.sys.mjs";

const MAX_ELEMENTS = 20000;
const MAX_STORAGE_LENGTH = 300000;
const EDITOR =
  "[contenteditable]:not([contenteditable='false'], [contenteditable] *)";

function pathTo(element) {
  const steps = [];
  let current = element;
  while (current && current !== current.ownerDocument.documentElement) {
    const { id, parentElement, ownerDocument } = current;
    if (id && ownerDocument.querySelectorAll(`#${CSS.escape(id)}`).length === 1) {
      steps.unshift(`#${CSS.escape(id)}`);
      return steps.join(" > ");
    }
    const position = [...parentElement.children].indexOf(current) + 1;
    steps.unshift(`:nth-child(${position})`);
    current = parentElement;
  }
  return [":root", ...steps].join(" > ");
}

function scrolledPanels(document) {
  return [...document.querySelectorAll("*")]
    .slice(0, MAX_ELEMENTS)
    .filter(({ scrollTop, scrollLeft }) => scrollTop || scrollLeft)
    .map(panel => ({
      path: pathTo(panel),
      top: panel.scrollTop,
      left: panel.scrollLeft,
    }));
}

function writtenEditors(document) {
  return [...document.querySelectorAll(EDITOR)]
    .filter(editor => editor.textContent.trim())
    .map(editor => ({
      path: pathTo(editor),
      html: editor.innerHTML,
      text: editor.textContent.trim(),
    }));
}

function startedMedia(document) {
  return [...document.querySelectorAll("video, audio")]
    .filter(({ currentTime, duration }) => currentTime && isFinite(duration))
    .map(media => ({ path: pathTo(media), time: media.currentTime }));
}

function storedEntries(storage) {
  return Object.fromEntries(
    Array.from({ length: storage.length }, (_, index) => {
      const name = storage.key(index);
      return [name, storage.getItem(name)];
    })
  );
}

function readStorage(window, name) {
  try {
    return withinBudget(storedEntries(window[name]), MAX_STORAGE_LENGTH);
  } catch {
    return { kept: {}, isComplete: true };
  }
}

export class ParkedPageChild extends JSWindowActorChild {
  receiveMessage({ name, data }) {
    switch (name) {
      case "ParkedPage:Read":
        return this.read();
      case "ParkedPage:Restore":
        return this.restore(data);
      case "ParkedPage:ReadSite":
        return readStorage(this.contentWindow, "localStorage").kept;
      case "ParkedPage:FillSite":
        return this.fillSite(data);
    }
    return null;
  }

  read() {
    const { contentWindow, document } = this;
    const { kept, isComplete } = readStorage(contentWindow, "sessionStorage");
    return {
      sessionStorage: kept,
      losses: [
        ...pageLosses(document),
        ...(isComplete ? [] : ["site-data"]),
      ],
      extras: {
        panels: scrolledPanels(document),
        editors: writtenEditors(document),
        media: startedMedia(document),
      },
    };
  }

  fillSite(entries) {
    const { localStorage } = this.contentWindow;
    for (const [name, value] of Object.entries(entries)) {
      localStorage.setItem(name, value);
    }
  }

  async restore(saved) {
    const [visit] =
      this.contentWindow.performance.getEntriesByType("navigation");
    const status = visit?.responseStatus ?? 0;
    const isComplete = await new PageRestorer(this.document, saved).run();
    return { status, isComplete };
  }
}
