export class EditorProblem extends Error {
  constructor(reason, details = {}) {
    super(reason);
    this.name = "EditorProblem";
    this.reason = reason;
    this.details = details;
  }
}
