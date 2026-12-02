// Loads the fonts and exposes Plainsight on window for the editor, the CLI and tests.
import * as Plainsight from './plainsight.js';
export async function ready() {
  if (document.fonts) {
    await Promise.all(['400', '500', '600', '700'].map(w => document.fonts.load(`${w} 14px "Hanken Grotesk"`)));
    await document.fonts.ready;
  }
  return Plainsight;
}
window.Plainsight = Plainsight;
window.PlainsightReady = ready();
