import { hasVerticalTabs } from "moz-src:///browser/components/meliodaslook/SidebarChoices.sys.mjs";

export function takeOverSidebarButton(window, slide, onPress) {
  const { SidebarController } = window;
  const pressOriginal = SidebarController.handleToolbarButtonClick;
  const nameOriginal = SidebarController.updateToolbarButton;

  SidebarController.handleToolbarButtonClick = async function () {
    if (!hasVerticalTabs()) {
      await pressOriginal.call(this);
    } else {
      onPress();
    }
  };

  SidebarController.updateToolbarButton = function (
    button = this.toolbarButton
  ) {
    nameOriginal.call(this, button);
    if (button && slide.isUsed) {
      button.checked = slide.isOpen;
      button.dataset.l10nId = slide.isOpen
        ? "sidebar-widget-hide-sidebar2"
        : "sidebar-widget-show-sidebar2";
    }
  };
}
