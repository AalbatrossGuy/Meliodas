import {
  describeValue,
  leakGuardText,
} from "moz-src:///browser/components/meliodasleakguard/LeakGuardText.sys.mjs";
import { StoppedLeaks } from "moz-src:///browser/components/meliodasleakguard/StoppedLeaks.sys.mjs";

const MAX_COMPANIES = 5;

function rowTexts(stopped) {
  const rows = stopped.slice(0, MAX_COMPANIES).map(({ company, values }) =>
    leakGuardText("leak-guard-panel-row", {
      company,
      values: new Intl.ListFormat().format(values.map(describeValue)),
    })
  );
  const hidden = stopped.length - rows.length;
  return hidden
    ? [...rows, leakGuardText("leak-guard-panel-more", { count: hidden })]
    : rows;
}

export function attachPanelList(list) {
  const { document, gBrowser } = list.documentGlobal;
  list.style.margin = "var(--arrowpanel-menuitem-margin)";
  list.style.padding = "var(--arrowpanel-menuitem-padding)";
  const refresh = () => {
    const stopped = StoppedLeaks.list(gBrowser.selectedBrowser);
    list.hidden = !stopped.length;
    const texts = [leakGuardText("leak-guard-panel-title"), ...rowTexts(stopped)];
    list.replaceChildren(
      ...texts.map((text, index) => {
        const row = document.createXULElement("description");
        row.className = index ? "text-deemphasized" : "trustpanel-header";
        row.textContent = text;
        return row;
      })
    );
  };
  list.closest("panel").addEventListener("popupshowing", refresh);
  refresh();
}
