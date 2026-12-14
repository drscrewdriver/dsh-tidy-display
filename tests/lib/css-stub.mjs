/**
 * Registered from the `test` script (node --import) so every suite runs under
 * the same module graph: component modules import their CSS modules, which this
 * hook turns into a key-string proxy.
 */
import { register } from 'node:module';

register('./css-loader.mjs', import.meta.url);
