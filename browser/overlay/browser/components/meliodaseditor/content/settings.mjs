const { EditorSettings, FONT_SIZES, TAB_SIZES } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/EditorSettings.sys.mjs"
);

const CHOICES = { fontSize: FONT_SIZES, tabSize: TAB_SIZES };
const SWITCHES = ["wrapsLines", "usesVimKeys", "tidiesOnSave"];

const element = id => document.getElementById(id);

export function startSettings(onChange) {
  const apply = () => onChange(EditorSettings.all()).catch(console.error);
  const settings = EditorSettings.all();
  for (const [name, values] of Object.entries(CHOICES)) {
    element(name).append(...values.map(value => new Option(value, value)));
    element(name).value = settings[name];
    element(name).addEventListener("change", ({ target }) => {
      EditorSettings.set(name, Number(target.value));
      apply();
    });
  }
  for (const name of SWITCHES) {
    element(name).checked = settings[name];
    element(name).addEventListener("change", ({ target }) => {
      EditorSettings.set(name, target.checked);
      apply();
    });
  }
  element("show-settings").addEventListener("click", () =>
    element("settings").showModal()
  );
  if (settings.usesVimKeys) {
    apply();
  }
}
