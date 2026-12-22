function growToFit(message) {
  const missingHeight = document.body.scrollHeight - window.innerHeight;
  if (message.offsetHeight && missingHeight > 0) {
    window.resizeBy(0, missingHeight);
  }
}

export function keepMessageInView(message) {
  new ResizeObserver(() => growToFit(message)).observe(message);
}
