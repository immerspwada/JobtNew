function isTestEnvironment() {
  return typeof process !== "undefined" && process?.env?.NODE_ENV === "test";
}

export function logInfo(...args) {
  if (isTestEnvironment()) return;
  console.info(...args);
}

export function logWarn(...args) {
  if (isTestEnvironment()) return;
  console.warn(...args);
}

export function logError(...args) {
  if (isTestEnvironment()) return;
  console.error(...args);
}
