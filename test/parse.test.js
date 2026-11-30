"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    parseInput,
    seriesKey,
    checkCapacity,
    findDuplicateSeries,
} = require("../melate-retro-fill.user.js");

test("CSV with game and contest prefix drops the first two values", () => {
    assert.deepEqual(parseInput("30,1621,3,15,23,24,28,32"), [[3, 15, 23, 24, 28, 32]]);
});

test("arrow format", () => {
    assert.deepEqual(
        parseInput(">>  3  -  15  -  23  -  24  -  28  -  32  <<"),
        [[3, 15, 23, 24, 28, 32]]
    );
});

test("plain CSV with flexible whitespace", () => {
    assert.deepEqual(parseInput("3, 15,   23,24, 28,32"), [[3, 15, 23, 24, 28, 32]]);
});

test("space-separated with leading zeros and misaligned lines", () => {
    const input = "  13  15  16  24  32  33\n03  14  18  19  34  35";
    assert.deepEqual(parseInput(input), [
        [13, 15, 16, 24, 32, 33],
        [3, 14, 18, 19, 34, 35],
    ]);
});

test("space-separated with tabs and mixed spacing", () => {
    assert.deepEqual(parseInput("\t03\t14 18   19 34 35  "), [[3, 14, 18, 19, 34, 35]]);
});

test("formats can be mixed and blank lines are ignored", () => {
    const input = "3,15,23,24,28,32\n\n>> 1 - 2 - 3 - 4 - 5 - 6 <<\n  07 08 09 10 11 12";
    assert.equal(parseInput(input).length, 3);
});

test("rejects empty input", () => {
    assert.throws(() => parseInput("  \n  "), /vacío/);
});

test("rejects more than six series", () => {
    const line = "1 2 3 4 5 6\n";
    assert.throws(() => parseInput(line.repeat(7)), /Demasiadas series/);
});

test("rejects a series with five numbers", () => {
    assert.throws(() => parseInput("03 14 18 19 34"), /se esperaban 6 números y hay 5/);
});

test("rejects a number out of range", () => {
    assert.throws(() => parseInput("03 14 18 19 34 40"), /fuera de rango/);
    assert.throws(() => parseInput("0,14,18,19,34,35"), /fuera de rango/);
});

test("rejects repeated numbers within a series", () => {
    assert.throws(() => parseInput("3 3 18 19 34 35"), /números repetidos/);
});

test("rejects unknown formats", () => {
    assert.throws(() => parseInput("3;15;23;24;28;32"), /formato no reconocido/);
});

test("seriesKey sorts numbers from arrays and table strings", () => {
    assert.equal(seriesKey([32, 3, 15, 28, 23, 24]), "3-15-23-24-28-32");
    assert.equal(seriesKey("32-3-15-28-23-24"), "3-15-23-24-28-32");
    assert.equal(seriesKey("03 - 15 - 23 - 24 - 28 - 32"), "3-15-23-24-28-32");
});

test("checkCapacity allows up to six series in total", () => {
    assert.doesNotThrow(() => checkCapacity(2, 4));
    assert.doesNotThrow(() => checkCapacity(6, 0));
    assert.throws(() => checkCapacity(3, 4), /ya tiene 4 series; solo caben 2 más/);
    assert.throws(() => checkCapacity(1, 6), /solo caben 0 más/);
});

test("findDuplicateSeries finds repeats within the input, in any order", () => {
    const messages = findDuplicateSeries([
        [1, 2, 3, 4, 5, 6],
        [7, 8, 9, 10, 11, 12],
        [6, 5, 4, 3, 2, 1],
    ]);
    assert.deepEqual(messages, ["La serie 3 (1-2-3-4-5-6) repite la serie 1."]);
});

test("findDuplicateSeries finds series already in the table", () => {
    const messages = findDuplicateSeries([[3, 15, 23, 24, 28, 32]], ["32-28-24-23-15-3"]);
    assert.deepEqual(messages, ['La serie 1 (3-15-23-24-28-32) ya está en "Mis combinaciones".']);
});

test("findDuplicateSeries returns nothing for distinct series", () => {
    assert.deepEqual(findDuplicateSeries([[1, 2, 3, 4, 5, 6]], ["7-8-9-10-11-12"]), []);
});
