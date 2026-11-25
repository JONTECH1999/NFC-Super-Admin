import assert from "node:assert/strict";
import test from "node:test";
import { createVCardNameFields } from "./vcard.js";

test("writes first, middle, and last names to separate vCard components", () => {
  assert.deepEqual(createVCardNameFields("Aljon Risa Alonzo"), [
    "N:Alonzo;Aljon;Risa;;",
    "FN:Aljon Risa Alonzo",
  ]);
});

test("keeps a single-word name in the given-name component", () => {
  assert.deepEqual(createVCardNameFields("Cher"), [
    "N:;Cher;;;",
    "FN:Cher",
  ]);
});

test("escapes punctuation in structured and display names", () => {
  assert.deepEqual(createVCardNameFields("Aljon, Risa;Alonzo"), [
    "N:Risa\\;Alonzo;Aljon\\,;;;",
    "FN:Aljon\\, Risa\\;Alonzo",
  ]);
});
