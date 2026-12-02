// Loads the fonts and exposes Clearflow on window for the editor, the CLI and tests.
import * as Clearflow from './clearflow.js';
export async function ready() {
  if (document.fonts) {
    await Promise.all(['400', '500', '600', '700'].map(w => document.fonts.load(`${w} 14px "Hanken Grotesk"`)));
    await document.fonts.ready;
  }
  return Clearflow;
}
window.Clearflow = Clearflow;
window.ClearflowReady = ready();
