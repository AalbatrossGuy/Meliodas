export function hidePreviewsInTheWay({ gBrowser, gURLBar }) {
  const { tabContainer } = gBrowser;
  tabContainer.addEventListener("mouseover", ({ target }) => {
    const isOverClose = target.classList?.contains("tab-close-button");
    if (isOverClose || gURLBar.view.isOpen) {
      tabContainer.previewPanel?.deactivate(null, { force: true });
    }
  });
}
