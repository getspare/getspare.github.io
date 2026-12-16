// Builds the engine tests for Node. The PDF and Excel readers are browser-only and not needed here.
export default {
  input: 'tests/engine.test.ts',
  platform: 'node',
  external: [/^pdfjs-dist/, /^read-excel-file/],
  output: { file: '.test-out/engine.mjs', format: 'esm' },
}
