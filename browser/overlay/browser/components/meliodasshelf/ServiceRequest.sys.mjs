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

export async function requestJson(address, options) {
  const response = await requestService(address, options);
  try {
    return await response.json();
  } catch {
    throw new ShelfError("unexpected-answer");
  }
}
