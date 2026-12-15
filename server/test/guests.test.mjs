import { test } from "node:test";
import assert from "node:assert/strict";
import { match, roomsOf, cleanList } from "../guests.mjs";
const L = [{ id: "1", name: "Margaret Anne O'Brien", room: "301s", alt: "Peggy" }, { id: "2", name: "John Smith", room: "204" }, { id: "3", name: "Mary Smith", room: "204" }, { id: "4", name: "Jürgen Müller-Weiß", room: "205-207" }, { id: "5", name: "Bo Li", room: "110" }];
const who = (n, r) => match(L, n, r).map(x => x.id).join("");
test("any part of the name with the right stateroom, typing mistakes forgiven", () => {
  for (const [n, r, want] of [["obrien", "301", "1"], ["O Brien", "301", "1"], ["O'BRIEN", "301s", "1"], ["Peggy", "301", "1"], ["Margret", "301", "1"], ["marg", " 301 ", "1"], ["Jon Smith", "204", "2"], ["SMITH JOHN", "Room 204", "2"], ["mary", "204", "3"], ["Muller", "207", "4"], ["Mueller", "205", "4"], ["weiss", "205", "4"], ["li", "110", "5"]]) assert.equal(who(n, r), want, n + " " + r);
});
test("two guests who share name and stateroom are both offered", () => { assert.equal(who("smith", "204"), "23"); assert.equal(who("smtih", "204"), "23"); });
test("a wrong name, a wrong stateroom or an empty field opens nothing", () => { for (const [n, r] of [["la", "110"], ["Smith", "205"], ["x", "204"], ["", "204"], ["Smith", ""], ["Johnson", "204"], ["smith", "20"], ["mrs", "204"]]) assert.equal(who(n, r), "", n + " " + r); });
test("staterooms: single use and adjoining", () => { assert.deepEqual(roomsOf("301s"), ["301"]); assert.deepEqual(roomsOf("405+407"), ["405", "407"]); });
test("only a name and a stateroom are kept, each guest once", () => { assert.deepEqual(cleanList([{ name: " Ann  Lee ", room: "101", passport: "X123", email: "a@b.c" }, { name: "ann lee", room: "101" }, { name: "No Room", room: "" }, null]), [{ name: "Ann Lee", room: "101", id: "" }]); });
