// Color theme and heading font ("look") for 2027 Command Center.
//
// A classic script, not an ES module: index.html loads it blocking in <head> so the
// saved look is on <html> before the first frame, and a dark theme never flashes pink
// at launch. It publishes its API as globalThis.CommandCenterLook for src/app.js.
//
// The look is saved under its own storage key instead of inside the main app state
// (cc27_state_v1) for two reasons: this script must read it before any module loads,
// and loadState() discards an unfinished first-launch setup, which would also throw
// away a look chosen during setup.
(function (root) {
  "use strict";

  var LOOK_STORAGE_KEY = "cc27_look_v1";

  // Every id here needs a matching [data-palette="<id>"] block in styles.css.
  var PALETTES = [
    { id: "blush", label: "Blush", hint: "Pink · default" },
    { id: "stone", label: "Stone", hint: "Neutral" },
    { id: "ocean", label: "Ocean", hint: "Blue" },
    { id: "sage", label: "Sage", hint: "Green" },
    { id: "lavender", label: "Lavender", hint: "Purple" },
    { id: "midnight", label: "Midnight", hint: "Dark" }
  ];

  var HEADING_FONTS = [
    { id: "serif", label: "Editorial", hint: "Serif headings" },
    { id: "sans", label: "Clean", hint: "Sans headings" }
  ];

  var DEFAULT_LOOK = { palette: "blush", headingFont: "serif" };

  function hasId(list, id) {
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === id) return true;
    }
    return false;
  }

  function normalizeLook(raw) {
    var source = raw && typeof raw === "object" ? raw : {};
    return {
      palette: hasId(PALETTES, source.palette) ? source.palette : DEFAULT_LOOK.palette,
      headingFont: hasId(HEADING_FONTS, source.headingFont)
        ? source.headingFont
        : DEFAULT_LOOK.headingFont
    };
  }

  function defaultStorage() {
    try {
      return root.localStorage || null;
    } catch (_) {
      // Safari throws on localStorage access when site data is blocked.
      return null;
    }
  }

  function loadLook(storage) {
    var store = storage === undefined ? defaultStorage() : storage;
    if (!store) return normalizeLook(null);
    try {
      return normalizeLook(JSON.parse(store.getItem(LOOK_STORAGE_KEY)));
    } catch (_) {
      return normalizeLook(null);
    }
  }

  // Returns the look as saved, or null when the device refused to store it.
  function saveLook(look, storage) {
    var store = storage === undefined ? defaultStorage() : storage;
    var normalized = normalizeLook(look);
    if (!store) return null;
    try {
      store.setItem(LOOK_STORAGE_KEY, JSON.stringify(normalized));
      return normalized;
    } catch (_) {
      return null;
    }
  }

  function applyLook(look, doc) {
    var target = doc || root.document;
    var normalized = normalizeLook(look);
    if (!target || !target.documentElement) return normalized;
    var html = target.documentElement;
    html.setAttribute("data-palette", normalized.palette);
    html.setAttribute("data-heading-font", normalized.headingFont);

    // The status bar tint lives in CSS (--chrome-color) so each color is defined once.
    // It reads empty if the stylesheet has not loaded, so the old tint stays until the
    // next applyLook call.
    var meta = target.querySelector ? target.querySelector('meta[name="theme-color"]') : null;
    var view = target.defaultView || root;
    if (meta && view && typeof view.getComputedStyle === "function") {
      var chrome = String(view.getComputedStyle(html).getPropertyValue("--chrome-color") || "").trim();
      if (chrome) meta.setAttribute("content", chrome);
    }
    return normalized;
  }

  root.CommandCenterLook = {
    LOOK_STORAGE_KEY: LOOK_STORAGE_KEY,
    PALETTES: PALETTES,
    HEADING_FONTS: HEADING_FONTS,
    DEFAULT_LOOK: DEFAULT_LOOK,
    normalizeLook: normalizeLook,
    loadLook: loadLook,
    saveLook: saveLook,
    applyLook: applyLook
  };

  if (root.document) {
    applyLook(loadLook());
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
