const MAX_ANSWER_BYTES = 32 * 1024 * 1024;

export class ShelfError extends Error {
  constructor(reason, status = 0) {
    super(`Home shelf: ${reason}`);
    this.reason = reason;
    this.status = status;
  }
}

function reasonFor(status) {
  const reasons = { 401: "wrong-key", 403: "not-allowed", 413: "too-large" };
  return reasons[status] ?? "refused";
}

export async function requestService(address, options = {}) {
  let response;
  try {
    response = await fetch(address, {
      cache: "no-store",
      redirect: "error",
      ...options,
      credentials: "omit",
    });
  } catch (error) {
    if (options.signal?.aborted) {
      throw new ShelfError("cancelled");
    }
    throw new ShelfError("unreachable");
  }
  if (!response.ok) {
    throw new ShelfError(reasonFor(response.status), response.status);
  }
  return response;
}

async function limitedText(response) {
  const declaredBytes = Number(response.headers.get("Content-Length")) || 0;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let receivedBytes = declaredBytes > MAX_ANSWER_BYTES ? declaredBytes : 0;
  let text = "";
  while (receivedBytes <= MAX_ANSWER_BYTES) {
    const { done, value } = await reader.read();
    if (done) {
      return text + decoder.decode();
    }
    receivedBytes += value.length;
    text += decoder.decode(value, { stream: true });
  }
  await reader.cancel();
  throw new ShelfError("too-large");
}

export async function requestJson(address, options) {
  const response = await requestService(address, options);
  const text = await limitedText(response).catch(error => {
    throw error instanceof ShelfError ? error : new ShelfError("unreachable");
  });
  try {
    return JSON.parse(text);
  } catch {
    throw new ShelfError("unexpected-answer");
  }
}
