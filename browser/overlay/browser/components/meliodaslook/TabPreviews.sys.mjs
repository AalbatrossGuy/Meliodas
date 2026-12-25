export function hidePreviewsInTheWay({ gBrowser, gURLBar }) {
  const { tabContainer } = gBrowser;
  tabContainer.addEventListener("mouseover", ({ target }) => {
    const isOverTip = target.closest?.(".tab-close-button, #meliodas-tab-site");
    if (isOverTip || gURLBar.view.isOpen) {
      tabContainer.previewPanel?.deactivate(null, { force: true });
    }
  });
}
