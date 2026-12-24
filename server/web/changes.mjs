import { fetchFromSync } from "./session.mjs";

const FIRST_RETRY_MS = 2000;
const LONGEST_RETRY_MS = 60000;

async function readEvents(signal, onChange) {
  const response = await fetchFromSync("events", { signal });
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) {
      return;
    }
    const events = (buffered + value).split("\n\n");
    buffered = events.pop();
    for (const event of events.filter(text => text.startsWith("data:"))) {
      onChange(JSON.parse(event.slice("data:".length)).collection);
    }
  }
}

export async function followChanges(signal, { onOpen, onChange, onSignedOut, onRefused }) {
  let retryDelay = FIRST_RETRY_MS;
  while (!signal.aborted) {
    try {
      await onOpen();
      await readEvents(signal, changed => {
        retryDelay = FIRST_RETRY_MS;
        onChange(changed);
      });
    } catch (error) {
      if (error.message === "signed-out") {
        onSignedOut();
        return;
      }
      if (error.message === "sync-server-403") {
        onRefused();
        return;
      }
    }
    await new Promise(resolve => setTimeout(resolve, retryDelay));
    retryDelay = Math.min(retryDelay * 2, LONGEST_RETRY_MS);
  }
}
