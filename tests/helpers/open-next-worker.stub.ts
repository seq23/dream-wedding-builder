// Stands in for .open-next/worker.js, which exists only after a build, so tests can
// drive worker.ts itself (vitest.config.ts aliases it here).
export default { fetch: async () => new Response('open-next stub', { status: 404 }) };
