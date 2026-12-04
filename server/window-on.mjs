// The sailing file that comes with the app (site/program.js) is written for the browser: it sets window.TC_PROGRAM.
// The server reads the same file, so it knows that cruise too. For that one moment it needs something called window.
export const made = typeof globalThis.window === "undefined";
if (made) globalThis.window = {};
