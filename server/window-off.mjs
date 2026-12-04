// See window-on.mjs. The sailing file has been read: its program is kept here and the borrowed "window" is put away again,
// so no other code on the server mistakes itself for running in a browser.
import { made } from "./window-on.mjs";
export const FILE = globalThis.window && globalThis.window.TC_PROGRAM && Array.isArray(globalThis.window.TC_PROGRAM.days) ? globalThis.window.TC_PROGRAM : null;
if (made) delete globalThis.window;
