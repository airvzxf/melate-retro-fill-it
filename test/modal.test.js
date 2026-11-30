"use strict";

// Tests the input modal and the page readiness check against a small fake
// DOM: just the element API the script uses, no browser.

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    isPageReady,
    waitForPage,
    showInputModal,
} = require("../melate-retro-fill.user.js");

function fakeElement(tagName) {
    const listeners = {};
    const element = {
        tagName,
        style: { cssText: "", display: "" },
        children: [],
        textContent: "",
        value: "",
        checked: false,
        disabled: false,
        removed: false,
        append: (...children) => element.children.push(...children),
        addEventListener: (type, fn) => (listeners[type] = listeners[type] || []).push(fn),
        click: () => (listeners.click || []).forEach((fn) => fn()),
        focus: () => {},
        remove: () => (element.removed = true),
    };
    return element;
}

function walk(element, found = []) {
    if (element && typeof element === "object") {
        found.push(element);
        (element.children || []).forEach((child) => walk(child, found));
    }
    return found;
}

function fakeRow(combination) {
    return {
        querySelectorAll: () => [
            { textContent: "A" },
            { textContent: combination },
            { textContent: "$10.00" },
            { textContent: "MR" },
        ],
    };
}

// A page whose "Mis combinaciones" table holds `rows` (change it at will).
// The fake MutationObserver only calls back when the test says so.
function fakePage() {
    const page = { rows: [], observers: [], body: fakeElement("body") };
    global.document = {
        body: page.body,
        createElement: fakeElement,
        querySelector: () => null,
        querySelectorAll: (selector) => (selector === "button" ? [] : page.rows.map(fakeRow)),
    };
    global.MutationObserver = class {
        constructor(callback) {
            this.callback = callback;
            this.active = false;
            page.observers.push(this);
        }
        observe() {
            this.active = true;
        }
        disconnect() {
            this.active = false;
        }
    };
    global.alert = () => {};
    page.mutate = () => page.observers.filter((o) => o.active).forEach((o) => o.callback());
    page.find = (predicate) => walk(page.body).find(predicate);
    page.button = (text) => page.find((el) => el.tagName === "button" && el.textContent === text);
    page.notice = () => page.find((el) => el.id === "melate-fill-existing");
    page.message = () => page.find((el) => el.id === "melate-fill-error");
    page.textarea = () => page.find((el) => el.tagName === "textarea");
    page.checkbox = () => page.find((el) => el.type === "checkbox");
    return page;
}

// Resolves to the modal's result, or "open" if it has not closed yet.
function state(promise) {
    return Promise.race([promise, new Promise((resolve) => setImmediate(() => resolve("open")))]);
}

test("the notice appears when the table loads after the modal opens", () => {
    const page = fakePage();
    showInputModal();
    // Hidden by its cssText ("display: none") until the table has series
    assert.notEqual(page.notice().style.display, "block");

    page.rows = ["1-2-3-4-5-6", "7-8-9-10-11-12"];
    page.mutate();
    assert.equal(page.notice().style.display, "block");
    assert.match(page.notice().children[0].textContent, /ya tiene 2 series/);
    assert.equal(page.checkbox().checked, true);
});

test('"Llenar series" stops once when the table has series the notice did not show', async () => {
    const page = fakePage();
    const result = showInputModal();
    page.textarea().value = "13 15 16 24 32 33";

    // The table fills in without the observer reporting it
    page.rows = ["1-2-3-4-5-6"];
    page.button("Llenar series").click();
    assert.equal(await state(result), "open");
    assert.equal(page.notice().style.display, "block");
    assert.match(page.message().textContent, /tiene 1 serie\. Revisa la opción de arriba/);

    page.button("Llenar series").click();
    assert.deepEqual(await result, { value: "13 15 16 24 32 33", replace: true });
});

test("an unchecked notice adds to the series of the table", async () => {
    const page = fakePage();
    page.rows = ["1-2-3-4-5-6"];
    const result = showInputModal();
    page.checkbox().checked = false;
    page.textarea().value = "13 15 16 24 32 33";
    page.button("Llenar series").click();
    assert.deepEqual(await result, { value: "13 15 16 24 32 33", replace: false });
});

test('"Borrar todo" asks to confirm before deleting', () => {
    const page = fakePage();
    page.rows = ["1-2-3-4-5-6"];
    showInputModal();
    page.button("Borrar todo").click();
    assert.match(page.message().textContent, /^Confirma: haz clic otra vez en "Borrar todo" para borrar el texto y eliminar la serie de/);
    assert.deepEqual(page.rows, ["1-2-3-4-5-6"]);
});

test("closing the modal stops watching the page", async () => {
    const page = fakePage();
    const result = showInputModal();
    assert.equal(page.observers[0].active, true);
    page.button("Cancelar").click();
    assert.equal(await result, null);
    assert.equal(page.observers[0].active, false);
});

// A page that renders the grid, the table and the buttons when told to.
function loadingPage() {
    const page = { numbers: 0, table: false, buttons: [] };
    global.document = {
        querySelector: (selector) => {
            const number = /value="(\d+)"/.exec(selector);
            if (number) return Number(number[1]) <= page.numbers ? {} : null;
            return selector === ".table-container table" && page.table ? {} : null;
        },
        querySelectorAll: () => page.buttons.map((text) => ({ textContent: ` ${text} ` })),
    };
    page.load = () => {
        page.numbers = 39;
        page.table = true;
        page.buttons = ["Limpiar", "Agregar", "Eliminar", "Comprar"];
    };
    return page;
}

test("the page is ready only with the grid, the table and the buttons", () => {
    const page = loadingPage();
    assert.equal(isPageReady(), false);
    page.load();
    assert.equal(isPageReady(), true);
    page.numbers = 38;
    assert.equal(isPageReady(), false);
    page.numbers = 39;
    page.buttons = ["Limpiar", "Agregar", "Eliminar"];
    assert.equal(isPageReady(), false);
    page.buttons.push("Comprar");
    page.table = false;
    assert.equal(isPageReady(), false);
});

test("waits for a page that renders late", async () => {
    const page = loadingPage();
    setTimeout(page.load, 300);
    assert.equal(await waitForPage(5000), true);
});

test("gives up on a page that never renders", async () => {
    loadingPage();
    assert.equal(await waitForPage(300), false);
});
