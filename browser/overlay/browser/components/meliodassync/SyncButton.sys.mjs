const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  CustomizableUI:
    "moz-src:///browser/components/customizableui/CustomizableUI.sys.mjs",
});

const SYNC_PAGE = "about:meliodas-sync";
const WIDGET_ID = "meliodas-sync-button";

export function createToolbarButton() {
  const existing = lazy.CustomizableUI.getWidget(WIDGET_ID);
  if (existing?.provider === lazy.CustomizableUI.PROVIDER_API) {
    return;
  }
  lazy.CustomizableUI.createWidget({
    id: WIDGET_ID,
    type: "button",
    label: "Sync",
    tooltiptext: "Meliodas Sync",
    defaultArea: lazy.CustomizableUI.AREA_NAVBAR,
    onCommand: event =>
      event.target.documentGlobal.openTrustedLinkIn(SYNC_PAGE, "tab"),
  });
}
