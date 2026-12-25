const VERTICAL_TABS_PREF = "sidebar.verticalTabs";
const STRIP_STYLES = "chrome://browser/content/meliodaslook/sidebar-main.css";

async function expandStrip(window) {
  if (!Services.prefs.getBoolPref(VERTICAL_TABS_PREF, false)) {
    return;
  }
  const { SidebarController } = window;
  await SidebarController.promiseInitialized;
  await SidebarController.waitUntilStable?.();
  SidebarController._state.launcherExpanded = true;
}

async function hideStripTools(window) {
  const { document, customElements } = window;
  await customElements.whenDefined("sidebar-main");
  const strip = document.querySelector("sidebar-main");
  await strip.updateComplete;
  const styles = document.createElementNS("http://www.w3.org/1999/xhtml", "link");
  styles.rel = "stylesheet";
  styles.href = STRIP_STYLES;
  strip.shadowRoot.append(styles);
}

export function setUpSidebar(window) {
  const expand = () => expandStrip(window);
  new window.MutationObserver(expand).observe(window.gBrowser.tabContainer, {
    attributeFilter: ["expanded"],
  });
  Services.prefs.addObserver(VERTICAL_TABS_PREF, expand);
  window.addEventListener(
    "unload",
    () => Services.prefs.removeObserver(VERTICAL_TABS_PREF, expand),
    { once: true }
  );
  hideStripTools(window);
  expand();
}
