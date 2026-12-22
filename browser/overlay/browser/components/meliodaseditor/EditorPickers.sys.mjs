const { nsIFilePicker } = Ci;

function show(browsingContext, title, mode, defaultName = "") {
  const picker = Cc["@mozilla.org/filepicker;1"].createInstance(nsIFilePicker);
  picker.init(browsingContext, title, mode);
  picker.appendFilters(nsIFilePicker.filterAll);
  picker.defaultString = defaultName;
  return new Promise(resolve =>
    picker.open(result =>
      resolve(result === nsIFilePicker.returnCancel ? null : picker)
    )
  );
}

export const EditorPickers = {
  async files(browsingContext, title) {
    const picker = await show(browsingContext, title, nsIFilePicker.modeOpenMultiple);
    return picker
      ? Array.from(
          picker.files,
          file => file.QueryInterface(Ci.nsIFile).path
        )
      : [];
  },

  async folder(browsingContext, title) {
    const picker = await show(browsingContext, title, nsIFilePicker.modeGetFolder);
    return picker?.file.path ?? null;
  },

  async destination(browsingContext, title, name) {
    const picker = await show(
      browsingContext,
      title,
      nsIFilePicker.modeSave,
      name
    );
    return picker?.file.path ?? null;
  },
};
