const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  BuiltInTools:
    "moz-src:///browser/components/meliodastools/BuiltInTools.sys.mjs",
  CustomizableUI:
    "moz-src:///browser/components/customizableui/CustomizableUI.sys.mjs",
});

const ARRANGED_PREF = "meliodas.look.toolbarArranged";
const VERTICAL_TABS_PREF = "sidebar.verticalTabs";
const SYNC_BUTTON = "meliodas-sync-button";
const RELOAD_BUTTON = "stop-reload-button";
const MOVED_TO_THE_MENU = new Set([
  "sidebar-button",
  "fxa-toolbar-menu-button",
  RELOAD_BUTTON,
]);

function isSpring(widgetId) {
  return widgetId.startsWith("customizableui-special-spring");
}

function clearToolbar() {
  const { CustomizableUI } = lazy;
  const placed = CustomizableUI.getWidgetIdsInArea(CustomizableUI.AREA_NAVBAR);
  for (const widgetId of placed) {
    if (MOVED_TO_THE_MENU.has(widgetId) || isSpring(widgetId)) {
      CustomizableUI.removeWidgetFromArea(widgetId);
    }
  }
}

function placeReloadButton() {
  const { CustomizableUI } = lazy;
  if (!Services.prefs.getBoolPref(VERTICAL_TABS_PREF, false)) {
    CustomizableUI.removeWidgetFromArea(RELOAD_BUTTON);
    return;
  }
  const forward = CustomizableUI.getPlacementOfWidget("forward-button");
  CustomizableUI.addWidgetToArea(
    RELOAD_BUTTON,
    CustomizableUI.AREA_NAVBAR,
    forward ? forward.position + 1 : 0
  );
}

function placeTools() {
  const { CustomizableUI, BuiltInTools } = lazy;
  const tools = CustomizableUI.getWidgetIdsInArea(
    CustomizableUI.AREA_ADDONS
  ).filter(widgetId => BuiltInTools.isToolWidget(widgetId));
  const syncButton = CustomizableUI.getWidget(SYNC_BUTTON);
  if (syncButton?.provider === CustomizableUI.PROVIDER_API) {
    tools.push(SYNC_BUTTON);
  }
  for (const widgetId of tools) {
    CustomizableUI.addWidgetToArea(widgetId, CustomizableUI.AREA_NAVBAR);
  }
}

function arrange() {
  clearToolbar();
  placeReloadButton();
  placeTools();
}

export const ToolbarArrangement = {
  init() {
    if (!Services.prefs.getBoolPref(ARRANGED_PREF, false)) {
      Services.prefs.setBoolPref(ARRANGED_PREF, true);
      arrange();
    }
    Services.prefs.addObserver(VERTICAL_TABS_PREF, placeReloadButton);
    lazy.CustomizableUI.addListener(this);
  },

  onAreaReset(area) {
    if (area === lazy.CustomizableUI.AREA_NAVBAR) {
      Services.tm.dispatchToMainThread(arrange);
    }
  },
};
