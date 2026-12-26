import { readFile } from 'node:fs/promises';
import { orderOf } from '../schedule.mjs';

try {
  if (process.argv.length !== 3) throw new Error('Usage: node examples/encode.mjs TRACE.json');
  const trace = JSON.parse(await readFile(process.argv[2], 'utf8'));
  if (!Array.isArray(trace)) throw new TypeError('Expected an array of check and attempt events');
  console.log(orderOf(trace.length / 2, trace));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
