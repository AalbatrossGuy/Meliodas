export const SLEEP_CHECK_ACTOR = "SleepCheck";

const pagesTypedIn = new WeakSet();

export function wasTypedIn({ browsingContext }) {
  return pagesTypedIn.has(browsingContext.currentWindowGlobal);
}

export async function isBusy({ browsingContext }) {
  const answers = browsingContext
    .getAllBrowsingContextsInSubtree()
    .map(context => context.currentWindowGlobal)
    .filter(frame => frame && !frame.isInitialDocument)
    .map(frame => frame.getActor(SLEEP_CHECK_ACTOR).sendQuery("SleepCheck:Read"));
  return (await Promise.all(answers)).includes(true);
}

export class SleepCheckParent extends JSWindowActorParent {
  receiveMessage() {
    const page = this.browsingContext?.top.currentWindowGlobal;
    if (page) {
      pagesTypedIn.add(page);
    }
  }
}
