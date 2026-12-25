const SMALLEST_WIDTH_PX = 200;
const LARGEST_WIDTH_PX = 360;
const BAR_OVER_PAGE =
  ":root[meliodas-sidebar-opens='over'][meliodas-sidebar-state='open']";

export function dragWidthOverPage(window, slide) {
  const { document, SidebarController } = window;
  const splitter = document.getElementById("sidebar-launcher-splitter");
  splitter.addEventListener("pointerdown", ({ button, pointerId }) => {
    if (!button && document.documentElement.matches(BAR_OVER_PAGE)) {
      splitter.setPointerCapture(pointerId);
    }
  });
  splitter.addEventListener("pointermove", ({ clientX, pointerId }) => {
    if (!splitter.hasPointerCapture(pointerId)) {
      return;
    }
    const width = window.RTL_UI ? window.innerWidth - clientX : clientX;
    SidebarController._state.expandedLauncherWidth = Math.min(
      Math.max(width, SMALLEST_WIDTH_PX),
      LARGEST_WIDTH_PX
    );
    slide.measure();
  });
}
