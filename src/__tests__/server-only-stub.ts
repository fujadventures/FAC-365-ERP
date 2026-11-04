// Vitest alias for the `server-only` guard package.
// In a Next.js build the real package makes any client import fail loudly;
// the test runner is a plain Node environment, so provide an empty module.
export {};
