/**
 * Test-only loader: renders `.css` / `.module.css` imports as an empty object
 * proxy so node can import the .tsx component tree (the browser gets real CSS
 * through the bundler; node tests only need the module graph to resolve).
 */
export async function load(url, context, nextLoad) {
  if (url.endsWith('.css')) {
    return {
      format: 'module',
      source: 'export default new Proxy({}, { get: (_, key) => String(key) })',
      shortCircuit: true,
    };
  }
  return nextLoad(url, context);
}
