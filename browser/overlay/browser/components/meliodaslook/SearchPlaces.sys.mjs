const places = new WeakMap();

export const PLACE_CHANGED = "meliodas-search-place-changed";
export const FROM_BAR = "meliodas-from-bar";

export const SearchPlaces = {
  keep(browser, place) {
    if (!browser) {
      return;
    }
    if (place) {
      places.set(browser, place);
    } else {
      places.delete(browser);
    }
    browser.dispatchEvent(new CustomEvent(PLACE_CHANGED, { bubbles: true }));
  },

  onScreen(browser) {
    const place = places.get(browser);
    if (!place) {
      return null;
    }
    const { left, top } = browser.getBoundingClientRect();
    const zoom = browser.fullZoom;
    return {
      left: left + place.left * zoom,
      top: top + place.top * zoom,
      width: place.width * zoom,
      height: place.height * zoom,
    };
  },

  isScrolledAway(browser) {
    const place = places.get(browser);
    return Boolean(place) && place.top < 0;
  },
};
