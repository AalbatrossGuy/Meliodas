const FIRST_CONTAINER = 2_000_100_000;
const LAST_CONTAINER = 2_000_199_999;

let nextContainer = FIRST_CONTAINER;

export const PreviewContainers = {
  create() {
    const userContextId = nextContainer;
    nextContainer =
      nextContainer === LAST_CONTAINER ? FIRST_CONTAINER : nextContainer + 1;
    return userContextId;
  },

  owns(userContextId) {
    return userContextId >= FIRST_CONTAINER && userContextId <= LAST_CONTAINER;
  },

  isPreview(browsingContext) {
    return this.owns(browsingContext.originAttributes.userContextId);
  },

  erase(userContextId) {
    return new Promise(resolve =>
      Services.clearData.deleteDataFromOriginAttributesPattern(
        { userContextId },
        { onDataDeleted: resolve }
      )
    );
  },
};
