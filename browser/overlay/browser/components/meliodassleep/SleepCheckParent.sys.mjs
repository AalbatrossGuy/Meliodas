export const SLEEP_CHECK_ACTOR = "SleepCheck";

const pagesTypedIn = new WeakSet();

export function wasTypedIn({ browsingContext }) {
  return pagesTypedIn.has(browsingContext.currentWindowGlobal);
}

function askFrames({ browsingContext }, question) {
  const answers = browsingContext
    .getAllBrowsingContextsInSubtree()
    .map(context => context.currentWindowGlobal)
    .filter(frame => frame && !frame.isInitialDocument)
    .map(frame => frame.getActor(SLEEP_CHECK_ACTOR).sendQuery(question));
  return Promise.all(answers);
}

export async function isBusy(browser) {
  return (await askFrames(browser, "SleepCheck:Read")).includes(true);
}

export async function pageWork(browser) {
  try {
    return (await askFrames(browser, "SleepCheck:Work")).flat();
  } catch {
    return [];
  }
}

export class SleepCheckParent extends JSWindowActorParent {
  receiveMessage() {
    const page = this.browsingContext?.top.currentWindowGlobal;
    if (page) {
      pagesTypedIn.add(page);
    }
  }
}
