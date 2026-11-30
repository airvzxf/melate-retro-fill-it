"use strict";

// Tests the "Mis combinaciones" helpers against a fake page that behaves
// like miloteria.mx: clicking a row selects it (class "melate-color") and
// "Eliminar" removes the selected row.

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    readCombinationsTable,
    deleteAllCombinations,
} = require("../melate-retro-fill.user.js");

function fakePage(combinations, { selectWorks = true, deleteWorks = true } = {}) {
    let rows = [];
    const makeRow = (combination, index) => {
        const classes = new Set(index === 0 ? ["melate-color"] : []);
        return {
            classes,
            combination,
            classList: { contains: (name) => classes.has(name) },
            querySelectorAll: () => [
                { textContent: "\n A \n" },
                { textContent: `\n ${combination}\n ` },
                { textContent: " $10.00 " },
                { textContent: " MR " },
            ],
            click: () => {
                if (!selectWorks) return;
                rows.forEach((row) => row.classes.delete("melate-color"));
                classes.add("melate-color");
            },
        };
    };
    rows = combinations.map(makeRow);

    const eliminar = {
        textContent: " Eliminar ",
        click: () => {
            if (deleteWorks) rows = rows.filter((row) => !row.classes.has("melate-color"));
        },
    };
    global.document = {
        querySelectorAll: (selector) => (selector === "button" ? [eliminar] : rows),
    };
    global.alert = () => {};
    return () => rows.map((row) => row.combination);
}

test("reads the combinations of the table", () => {
    fakePage(["13-15-16-24-32-33", "3-14-18-19-34-35"]);
    assert.deepEqual(readCombinationsTable(), ["13-15-16-24-32-33", "3-14-18-19-34-35"]);
});

test("deletes every series", async () => {
    const left = fakePage(["13-15-16-24-32-33", "3-14-18-19-34-35", "1-2-3-4-5-6"]);
    assert.equal(await deleteAllCombinations(), true);
    assert.deepEqual(left(), []);
});

test("an empty table needs no deletion", async () => {
    fakePage([]);
    assert.equal(await deleteAllCombinations(), true);
});

test("stops when a row cannot be selected", async () => {
    const left = fakePage(["1-2-3-4-5-6", "7-8-9-10-11-12"], { selectWorks: false });
    assert.equal(await deleteAllCombinations(), false);
    assert.deepEqual(left(), ["7-8-9-10-11-12"]);
});

test('stops when "Eliminar" does not remove the row', async () => {
    const left = fakePage(["1-2-3-4-5-6"], { deleteWorks: false });
    assert.equal(await deleteAllCombinations(), false);
    assert.deepEqual(left(), ["1-2-3-4-5-6"]);
});
