// ==UserScript==
// @name         Melate Retro Fill-It
// @namespace    https://github.com/airvzxf/melate-retro-fill-it
// @version      1.4.0
// @description  Automate number selection and series submission on Melate Retro lottery page.
// @author       airvzxf
// @match        https://miloteria.mx/melate-retro*
// @match        https://miloteria.mx/buy*
// @icon         https://miloteria.mx/favicon.ico
// @license      AGPL-3.0-or-later
// @downloadURL  https://github.com/airvzxf/melate-retro-fill-it/releases/latest/download/melate-retro-fill.user.js
// @updateURL    https://github.com/airvzxf/melate-retro-fill-it/releases/latest/download/melate-retro-fill.user.js
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
    "use strict";

    const SCRIPT_PREFIX = "[Melate Retro Fill-It]";
    const MAX_SERIES = 6;
    const NUMBERS_PER_SERIES = 6;
    const MIN_NUMBER = 1;
    const MAX_NUMBER = 39;
    const DELAY_BETWEEN_ACTIONS_MS = 400;
    const DELAY_BETWEEN_SERIES_MS = 800;
    // How long to wait for the page to render the grid, buttons and table
    const PAGE_READY_TIMEOUT_MS = 30000;
    const PAGE_READY_POLL_MS = 200;
    // Buttons of the page the script clicks
    const PAGE_BUTTONS = ["Limpiar", "Agregar", "Eliminar", "Comprar"];
    // Class the page puts on the selected row of "Mis combinaciones"
    const SELECTED_ROW_CLASS = "melate-color";

    /**
     * Log a message to the console with the script prefix.
     * @param  {...any} args - Arguments to log.
     */
    function log(...args) {
        console.log(SCRIPT_PREFIX, ...args);
    }

    /**
     * Log an error to the console with the script prefix.
     * @param  {...any} args - Arguments to log.
     */
    function error(...args) {
        console.error(SCRIPT_PREFIX, ...args);
        alert(`${SCRIPT_PREFIX}\n\n${args.join(" ")}`);
    }

    /**
     * Count of series in Spanish: "1 serie", "3 series".
     * @param {number} n - Number of series.
     * @returns {string}
     */
    function seriesCount(n) {
        return `${n} ${n === 1 ? "serie" : "series"}`;
    }

    /**
     * Wait for a specified duration.
     * @param {number} ms - Milliseconds to wait.
     * @returns {Promise<void>}
     */
    function sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    /**
     * Parse input text into an array of number arrays (series).
     * Supports four formats:
     *   1. CSV with game/contest prefix: "30,1621,3,15,23,24,28,32"
     *   2. Arrow format:                 ">>  3  -  15  -  23  -  24  -  28  -  32  <<"
     *   3. Plain comma-separated:        "3,15,23,24,28,32" or "3, 15,   23,24, 28,32"
     *   4. Whitespace-separated:         "  03  14  18  19  34  35" (any spaces/tabs, leading zeros)
     *
     * @param {string} rawInput - The raw text input from the user.
     * @returns {number[][]} An array of series, each containing 6 numbers.
     */
    function parseInput(rawInput) {
        const lines = rawInput
            .split("\n")
            .map((line) => line.trim())
            .filter((line) => line.length > 0);

        if (lines.length === 0) {
            throw new Error("El texto está vacío. Pega al menos una serie.");
        }

        if (lines.length > MAX_SERIES) {
            throw new Error(
                `Demasiadas series: hay ${lines.length} y el máximo es ${MAX_SERIES}.`
            );
        }

        const allSeries = [];

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            let numbers;

            if (line.includes(">>") && line.includes("<<")) {
                // Arrow format: ">>  3  -  15  -  23  -  24  -  28  -  32  <<"
                const content = line.replace(/^.*>>/, "").replace(/<<.*$/, "");
                numbers = content
                    .split("-")
                    .map((n) => n.trim())
                    .filter((n) => n.length > 0)
                    .map(Number);
            } else if (line.includes(",")) {
                // CSV format: could be "30,1621,3,15,23,24,28,32" or "3,15,23,24,28,32"
                const parts = line
                    .split(",")
                    .map((n) => n.trim())
                    .filter((n) => n.length > 0)
                    .map(Number);

                if (parts.length === 8) {
                    // CSV with game number and contest: skip first 2 values
                    numbers = parts.slice(2);
                } else if (parts.length === NUMBERS_PER_SERIES) {
                    // Plain comma-separated: "3,15,23,24,28,32"
                    numbers = parts;
                } else {
                    throw new Error(
                        `Línea ${i + 1}: se esperaban ${NUMBERS_PER_SERIES} u 8 valores separados por comas y hay ${parts.length}. Línea: "${line}"`
                    );
                }
            } else if (/^\d+(\s+\d+)*$/.test(line)) {
                // Whitespace-separated: "  03  14  18  19  34  35" (spaces or tabs, any amount)
                numbers = line.split(/\s+/).map(Number);
            } else {
                throw new Error(
                    `Línea ${i + 1}: formato no reconocido. Línea: "${line}"`
                );
            }

            // Validate the parsed numbers
            if (numbers.length !== NUMBERS_PER_SERIES) {
                throw new Error(
                    `Línea ${i + 1}: se esperaban ${NUMBERS_PER_SERIES} números y hay ${numbers.length}. Línea: "${line}"`
                );
            }

            for (const num of numbers) {
                if (isNaN(num) || !Number.isInteger(num)) {
                    throw new Error(
                        `Línea ${i + 1}: hay un número no válido. Línea: "${line}"`
                    );
                }
                if (num < MIN_NUMBER || num > MAX_NUMBER) {
                    throw new Error(
                        `Línea ${i + 1}: el número ${num} está fuera de rango (${MIN_NUMBER}-${MAX_NUMBER}). Línea: "${line}"`
                    );
                }
            }

            // Check for duplicate numbers within the same series
            const uniqueNumbers = new Set(numbers);
            if (uniqueNumbers.size !== numbers.length) {
                throw new Error(
                    `Línea ${i + 1}: hay números repetidos. Línea: "${line}"`
                );
            }

            allSeries.push(numbers);
        }

        return allSeries;
    }

    /**
     * Build a comparable key for a series: its numbers sorted ascending,
     * joined with "-". Accepts an array of numbers or a "3-15-23" string.
     * @param {number[]|string} series - The series to normalize.
     * @returns {string} The key, e.g. "3-15-23-24-28-32".
     */
    function seriesKey(series) {
        const numbers = Array.isArray(series)
            ? series
            : String(series).split("-").map((n) => Number(n.trim()));
        return [...numbers].sort((a, b) => a - b).join("-");
    }

    /**
     * Check that the new series fit next to the ones already in the table.
     * @param {number} newCount - Number of series to add.
     * @param {number} existingCount - Number of series already in the table.
     * @throws {Error} If the total would exceed MAX_SERIES.
     */
    function checkCapacity(newCount, existingCount) {
        if (newCount + existingCount > MAX_SERIES) {
            const free = Math.max(MAX_SERIES - existingCount, 0);
            throw new Error(
                `La tabla ya tiene ${seriesCount(existingCount)}; solo caben ${free} más (máximo ${MAX_SERIES}). Elimina series de "Mis combinaciones" o pega menos.`
            );
        }
    }

    /**
     * Find repeated series: within the input, and against the table.
     * @param {number[][]} seriesList - The parsed series to add.
     * @param {string[]} existingCombinations - Combinations already in the table.
     * @returns {string[]} One message per repeated series; empty if none.
     */
    function findDuplicateSeries(seriesList, existingCombinations = []) {
        const messages = [];
        const existingKeys = new Set(existingCombinations.map(seriesKey));
        const seen = new Map();

        seriesList.forEach((series, i) => {
            const key = seriesKey(series);
            if (seen.has(key)) {
                messages.push(
                    `La serie ${i + 1} (${key}) repite la serie ${seen.get(key) + 1}.`
                );
            } else {
                seen.set(key, i);
            }
            if (existingKeys.has(key)) {
                messages.push(
                    `La serie ${i + 1} (${key}) ya está en "Mis combinaciones".`
                );
            }
        });

        return messages;
    }

    /**
     * Find a button element by its visible text content.
     * @param {string} text - The exact text to search for.
     * @returns {HTMLButtonElement|null} The button element or null.
     */
    function findButtonByText(text) {
        const buttons = document.querySelectorAll("button");
        return (
            [...buttons].find(
                (btn) => btn.textContent.trim() === text
            ) || null
        );
    }

    /**
     * Check that the page has rendered everything the script uses: the
     * number grid, the "Mis combinaciones" table and the page buttons.
     * @returns {boolean} True if the page is ready.
     */
    function isPageReady() {
        // The cell class changes with its state ("number-container",
        // "-selected" or "-block" once six numbers are picked)
        for (let num = MIN_NUMBER; num <= MAX_NUMBER; num++) {
            if (!document.querySelector(`td[class*="number-container"] input[value="${num}"]`)) {
                return false;
            }
        }
        return (
            document.querySelector(".table-container table") !== null &&
            PAGE_BUTTONS.every((text) => findButtonByText(text) !== null)
        );
    }

    /**
     * Wait until the page is ready (see isPageReady).
     * @param {number} [timeoutMs] - Maximum time to wait.
     * @returns {Promise<boolean>} True if the page became ready in time.
     */
    async function waitForPage(timeoutMs = PAGE_READY_TIMEOUT_MS) {
        const deadline = Date.now() + timeoutMs;
        while (!isPageReady()) {
            if (Date.now() >= deadline) {
                return false;
            }
            await sleep(PAGE_READY_POLL_MS);
        }
        return true;
    }

    /**
     * Click a number cell in the selection grid.
     * The Vue event handler is on the <label> element, not the <td>.
     * Clicking the <td> directly does NOT trigger Vue's reactive system.
     * @param {number} num - The number to select (1-39).
     * @returns {boolean} True if the number was found and clicked.
     */
    function clickNumber(num) {
        const input = document.querySelector(
            `td.number-container input[value="${num}"]`
        );
        if (!input) {
            error(`No se encontró el número ${num} en la cuadrícula.`);
            return false;
        }
        const label = input.closest("label");
        if (!label) {
            error(`No se encontró la etiqueta del número ${num}.`);
            return false;
        }
        label.click();
        return true;
    }

    /**
     * Clear the currently selected numbers using the "Limpiar" button.
     * @returns {boolean} True if the button was found and clicked.
     */
    function clearSelectedNumbers() {
        const limpiarBtn = findButtonByText("Limpiar");
        if (!limpiarBtn) {
            error('No se encontró el botón "Limpiar".');
            return false;
        }
        limpiarBtn.click();
        return true;
    }

    /**
     * Read the current series from the "Mis combinaciones" table.
     * Uses the scoped selector ".table-container table tr" to avoid
     * matching the number grid or other tables on the page.
     * @returns {string[]} Array of combination strings (e.g., ["3-15-23-24-28-32"]).
     */
    function readCombinationsTable() {
        return getCombinationRows().map((row) =>
            row.querySelectorAll("td")[1].textContent.trim()
        );
    }

    /**
     * Get the rows of the "Mis combinaciones" table that hold a series.
     * @returns {HTMLTableRowElement[]} The rows, in table order.
     */
    function getCombinationRows() {
        const rows = document.querySelectorAll(".table-container table tr");
        return [...rows].filter((row) => {
            const cells = row.querySelectorAll("td");
            // The combination is in the second cell
            const combinationText = cells[1]?.textContent?.trim();
            return cells.length >= 3 && /^\d/.test(combinationText || "");
        });
    }

    /**
     * Delete every series from "Mis combinaciones": select the first row
     * (the page marks it with SELECTED_ROW_CLASS) and click "Eliminar",
     * until the table is empty. Stops if a row cannot be selected or
     * "Eliminar" does not remove it.
     * @returns {Promise<boolean>} True if the table ended up empty.
     */
    async function deleteAllCombinations() {
        const initialCount = getCombinationRows().length;

        for (let attempt = 0; attempt <= initialCount; attempt++) {
            const rows = getCombinationRows();
            if (rows.length === 0) {
                log(`Se eliminaron de la tabla: ${seriesCount(initialCount)}.`);
                return true;
            }

            const row = rows[0];
            const combination = row.querySelectorAll("td")[1].textContent.trim();
            if (!row.classList.contains(SELECTED_ROW_CLASS)) {
                row.click();
                await sleep(DELAY_BETWEEN_ACTIONS_MS);
            }
            if (!row.classList.contains(SELECTED_ROW_CLASS)) {
                error(`No se pudo seleccionar la serie ${combination} en la tabla. Elimina las series a mano.`);
                return false;
            }

            const eliminarBtn = findButtonByText("Eliminar");
            if (!eliminarBtn) {
                error('No se encontró el botón "Eliminar". Elimina las series a mano.');
                return false;
            }
            eliminarBtn.click();
            await sleep(DELAY_BETWEEN_SERIES_MS);

            if (getCombinationRows().length >= rows.length) {
                error(`"Eliminar" no quitó la serie ${combination}. Elimina las series a mano.`);
                return false;
            }
            log(`Se eliminó la serie ${combination}.`);
        }

        const left = getCombinationRows().length;
        if (left > 0) {
            error(`Siguen en la tabla: ${seriesCount(left)}. Elimínalas a mano.`);
            return false;
        }
        return true;
    }

    /**
     * Validate that the added series match the expected series.
     * Series that were in the table before the script ran are skipped:
     * the new ones are appended after them.
     * @param {number[][]} expectedSeries - The series that should be in the table.
     * @param {number} existingCount - Series in the table before adding.
     * @returns {boolean} True if all series are present and correct.
     */
    function validateCombinations(expectedSeries, existingCount = 0) {
        const tableCombinations = readCombinationsTable();
        const expectedTotal = existingCount + expectedSeries.length;

        if (tableCombinations.length !== expectedTotal) {
            error(
                `Falló la validación: se esperaban ${seriesCount(expectedTotal)} (${existingCount} que ya estaban + ${expectedSeries.length} nuevas) y la tabla tiene ${tableCombinations.length}.`
            );
            return false;
        }

        const addedCombinations = tableCombinations.slice(existingCount);
        for (let i = 0; i < expectedSeries.length; i++) {
            // The table might sort numbers, so sort both for comparison
            const expectedSorted = seriesKey(expectedSeries[i]);
            const tableSorted = seriesKey(addedCombinations[i]);

            if (expectedSorted !== tableSorted) {
                error(
                    `Falló la validación en la serie ${i + 1}: se esperaba "${expectedSorted}" y la tabla tiene "${tableSorted}".`
                );
                return false;
            }
        }

        log("Todas las series se validaron correctamente.");
        return true;
    }

    /**
     * Main automation: select numbers, add series, validate, and purchase.
     * @param {number[][]} seriesList - Array of series to add.
     * @param {number} existingCount - Series already in the table.
     */
    async function fillSeries(seriesList, existingCount = 0) {
        log(`Llenando ${seriesCount(seriesList.length)}...`);
        if (existingCount > 0) {
            log(`La tabla ya tiene ${seriesCount(existingCount)}; las nuevas se agregan al final.`);
        }

        for (let i = 0; i < seriesList.length; i++) {
            const series = seriesList[i];
            log(`Serie ${i + 1}/${seriesList.length}: [${series.join(", ")}]`);

            // Clear any currently selected numbers
            clearSelectedNumbers();
            await sleep(DELAY_BETWEEN_ACTIONS_MS);

            // Select each number in the series
            for (const num of series) {
                const clicked = clickNumber(num);
                if (!clicked) {
                    error(`No se pudo seleccionar el número ${num}. Se detiene.`);
                    return;
                }
                await sleep(100);
            }

            await sleep(DELAY_BETWEEN_ACTIONS_MS);

            // Click "Agregar" to add the series
            const agregarBtn = findButtonByText("Agregar");
            if (!agregarBtn) {
                error('No se encontró el botón "Agregar". Se detiene.');
                return;
            }
            agregarBtn.click();
            log(`Serie ${i + 1} agregada.`);

            await sleep(DELAY_BETWEEN_SERIES_MS);
        }

        // Validate the combinations in the table
        log("Validando las combinaciones de la tabla...");
        await sleep(DELAY_BETWEEN_ACTIONS_MS);
        const isValid = validateCombinations(seriesList, existingCount);

        if (!isValid) {
            error("Falló la validación. Revisa las series a mano.");
            return;
        }

        // Click "Comprar" to proceed to purchase
        log("Clic en 'Comprar' para ir a la compra...");
        const comprarBtn = findButtonByText("Comprar");
        if (!comprarBtn) {
            error('No se encontró el botón "Comprar".');
            return;
        }
        comprarBtn.click();
        log("Abriendo la página de compra. Revisa y haz clic en 'Pagar' para confirmar, o en 'Cancelar' para regresar.");
    }

    /**
     * Create and display a custom modal dialog with a textarea for multi-line input.
     * Returns a Promise that resolves with the textarea content and whether
     * to replace the series already in the table, or null if cancelled.
     * @returns {Promise<{value: string, replace: boolean}|null>}
     */
    function showInputModal() {
        return new Promise((resolve) => {
            // Overlay background
            const overlay = document.createElement("div");
            overlay.id = "melate-fill-overlay";
            overlay.style.cssText = `
                position: fixed;
                top: 0; left: 0; right: 0; bottom: 0;
                background: rgba(0, 0, 0, 0.6);
                z-index: 99999;
                display: flex;
                align-items: center;
                justify-content: center;
                font-family: 'Segoe UI', Arial, sans-serif;
            `;

            // Modal container
            const modal = document.createElement("div");
            modal.style.cssText = `
                background: #fff;
                border-radius: 12px;
                padding: 24px;
                width: 520px;
                max-width: 90vw;
                max-height: 90vh;
                box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
                display: flex;
                flex-direction: column;
                gap: 16px;
            `;

            // Title
            const title = document.createElement("h2");
            title.textContent = "Melate Retro Fill-It";
            title.style.cssText = `
                margin: 0;
                color: #c41e3a;
                font-size: 20px;
                font-weight: 700;
                text-align: center;
            `;

            // Instructions
            const instructions = document.createElement("div");
            instructions.style.cssText = `
                font-size: 13px;
                color: #555;
                line-height: 1.5;
            `;
            instructions.innerHTML = `
                <p style="margin: 0 0 8px 0;">Pega tus series abajo (una por línea, máximo 6). Formatos aceptados:</p>
                <ul style="margin: 0; padding-left: 20px; list-style: disc;">
                    <li><code>30,1621,3,15,23,24,28,32</code> — CSV con prefijo</li>
                    <li><code>&gt;&gt; 3 - 15 - 23 - 24 - 28 - 32 &lt;&lt;</code> — Formato con flechas</li>
                    <li><code>3,15,23,24,28,32</code> — CSV simple</li>
                    <li><code>03  15  23  24  28  32</code> — Separados por espacios</li>
                </ul>
            `;

            // Textarea
            const textarea = document.createElement("textarea");
            textarea.id = "melate-fill-input";
            textarea.placeholder = "Pega tus series aquí...";
            textarea.style.cssText = `
                width: 100%;
                height: 180px;
                border: 2px solid #ddd;
                border-radius: 8px;
                padding: 12px;
                font-family: 'Consolas', 'Monaco', monospace;
                font-size: 14px;
                line-height: 1.6;
                resize: vertical;
                box-sizing: border-box;
                outline: none;
                transition: border-color 0.2s;
            `;
            textarea.addEventListener("focus", () => {
                textarea.style.borderColor = "#c41e3a";
            });
            textarea.addEventListener("blur", () => {
                textarea.style.borderColor = "#ddd";
            });

            // Notice shown when "Mis combinaciones" already has series
            const notice = document.createElement("div");
            notice.id = "melate-fill-existing";
            notice.style.cssText = `
                display: none;
                background: #fff8e6;
                border: 1px solid #e6c36a;
                border-radius: 8px;
                padding: 10px 14px;
                color: #6b4e00;
                font-size: 13px;
                line-height: 1.4;
            `;
            const noticeText = document.createElement("div");
            const replaceLabel = document.createElement("label");
            replaceLabel.style.cssText = "display: flex; gap: 6px; align-items: center; margin-top: 6px; cursor: pointer;";
            const replaceCheckbox = document.createElement("input");
            replaceCheckbox.type = "checkbox";
            replaceCheckbox.checked = true;
            replaceLabel.append(
                replaceCheckbox,
                "Reemplazarlas con las series pegadas (se eliminan al hacer clic en \"Llenar series\")"
            );
            notice.append(noticeText, replaceLabel);

            // Series count the notice shows (0 while it is hidden)
            let noticeCount = 0;

            function updateNotice() {
                const count = readCombinationsTable().length;
                if (count === noticeCount) {
                    return;
                }
                noticeCount = count;
                notice.style.display = count > 0 ? "block" : "none";
                noticeText.textContent = `"Mis combinaciones" ya tiene ${seriesCount(count)}.`;
            }

            // The page may render the table after the modal opens, and the
            // table changes when series are deleted: keep the notice current
            const tableObserver = new MutationObserver(updateNotice);

            // Button container
            const btnContainer = document.createElement("div");
            btnContainer.style.cssText = `
                display: flex;
                gap: 12px;
                justify-content: flex-end;
            `;

            // Clear & Delete button: empties the textarea and deletes the
            // series of "Mis combinaciones" (asks for a second click first)
            const clearBtn = document.createElement("button");
            clearBtn.textContent = "Borrar todo";
            clearBtn.style.cssText = `
                padding: 10px 16px;
                margin-right: auto;
                border: 2px solid #e88;
                border-radius: 8px;
                background: #fff;
                color: #c00;
                font-size: 14px;
                font-weight: 600;
                cursor: pointer;
            `;

            // Cancel button
            const cancelBtn = document.createElement("button");
            cancelBtn.textContent = "Cancelar";
            cancelBtn.style.cssText = `
                padding: 10px 24px;
                border: 2px solid #ccc;
                border-radius: 8px;
                background: #fff;
                color: #666;
                font-size: 14px;
                font-weight: 600;
                cursor: pointer;
                transition: all 0.2s;
            `;
            cancelBtn.addEventListener("mouseenter", () => {
                cancelBtn.style.borderColor = "#999";
                cancelBtn.style.color = "#333";
            });
            cancelBtn.addEventListener("mouseleave", () => {
                cancelBtn.style.borderColor = "#ccc";
                cancelBtn.style.color = "#666";
            });

            // Submit button
            const submitBtn = document.createElement("button");
            submitBtn.textContent = "Llenar series";
            submitBtn.style.cssText = `
                padding: 10px 24px;
                border: none;
                border-radius: 8px;
                background: #c41e3a;
                color: #fff;
                font-size: 14px;
                font-weight: 600;
                cursor: pointer;
                transition: background 0.2s;
            `;
            submitBtn.addEventListener("mouseenter", () => {
                submitBtn.style.background = "#a01830";
            });
            submitBtn.addEventListener("mouseleave", () => {
                submitBtn.style.background = "#c41e3a";
            });

            // Message area (errors and status)
            const errorDiv = document.createElement("div");
            errorDiv.id = "melate-fill-error";
            errorDiv.style.cssText = `
                display: none;
                border-radius: 8px;
                padding: 10px 14px;
                font-size: 13px;
                line-height: 1.4;
            `;

            // Cleanup helper
            function cleanup() {
                tableObserver.disconnect();
                overlay.remove();
            }

            // Cancel action
            cancelBtn.addEventListener("click", () => {
                cleanup();
                resolve(null);
            });

            // Text whose repeated series the user already confirmed
            let confirmedDuplicatesFor = null;

            function showMessage(message, isError) {
                errorDiv.textContent = message;
                errorDiv.style.background = isError ? "#fff3f3" : "#f0f9f0";
                errorDiv.style.border = isError ? "1px solid #e88" : "1px solid #8c8";
                errorDiv.style.color = isError ? "#c00" : "#262";
                errorDiv.style.display = "block";
            }

            function showError(message) {
                showMessage(message, true);
            }

            function showWarning(message) {
                errorDiv.textContent = message;
                errorDiv.style.background = "#fff8e6";
                errorDiv.style.border = "1px solid #e6c36a";
                errorDiv.style.color = "#6b4e00";
                errorDiv.style.display = "block";
            }

            // Clear & Delete action
            let confirmDeleteCount = null;
            clearBtn.addEventListener("click", async () => {
                const count = readCombinationsTable().length;
                if (count === 0) {
                    textarea.value = "";
                    confirmDeleteCount = null;
                    showMessage("Texto borrado. \"Mis combinaciones\" ya está vacía.", false);
                    textarea.focus();
                    return;
                }
                if (confirmDeleteCount !== count) {
                    confirmDeleteCount = count;
                    showWarning(
                        `Confirma: haz clic otra vez en "Borrar todo" para borrar el texto y eliminar ${count === 1 ? "la serie" : `las ${count} series`} de "Mis combinaciones".`
                    );
                    return;
                }

                confirmDeleteCount = null;
                const buttons = [clearBtn, cancelBtn, submitBtn];
                buttons.forEach((btn) => (btn.disabled = true));
                showMessage(`Eliminando ${seriesCount(count)}...`, false);
                const deleted = await deleteAllCombinations();
                buttons.forEach((btn) => (btn.disabled = false));
                updateNotice();

                if (deleted) {
                    // Selecting rows loads their numbers in the grid
                    clearSelectedNumbers();
                    textarea.value = "";
                    showMessage(`Texto borrado y ${count === 1 ? "1 serie eliminada" : `${count} series eliminadas`}.`, false);
                } else {
                    showError("No se pudieron eliminar algunas series. Revisa \"Mis combinaciones\" y elimínalas a mano.");
                }
                textarea.focus();
            });

            // Submit action
            submitBtn.addEventListener("click", () => {
                const value = textarea.value.trim();
                if (value.length === 0) {
                    showError("Pega al menos una serie.");
                    return;
                }

                // Validate before closing the modal
                try {
                    const seriesList = parseInput(value);
                    const tableSeries = readCombinationsTable();
                    // Never replace or add to series the user has not seen
                    // in the notice: show them and wait for another click
                    if (tableSeries.length !== noticeCount) {
                        updateNotice();
                        showWarning(
                            `"Mis combinaciones" tiene ${seriesCount(tableSeries.length)}. Revisa la opción de arriba y haz clic otra vez en "Llenar series".`
                        );
                        return;
                    }
                    const replace = tableSeries.length > 0 && replaceCheckbox.checked;
                    const existing = replace ? [] : tableSeries;
                    checkCapacity(seriesList.length, existing.length);

                    const duplicates = findDuplicateSeries(seriesList, existing);
                    if (duplicates.length > 0 && confirmedDuplicatesFor !== value) {
                        confirmedDuplicatesFor = value;
                        showError(
                            `${duplicates.join(" ")} Haz clic otra vez en "Llenar series" para agregarla de todos modos, o edita las series.`
                        );
                        return;
                    }

                    cleanup();
                    resolve({ value, replace });
                } catch (err) {
                    showError(err.message);
                }
            });

            // Close on Escape key
            overlay.addEventListener("keydown", (e) => {
                if (e.key === "Escape") {
                    cleanup();
                    resolve(null);
                }
            });

            // Ctrl+Enter to submit
            textarea.addEventListener("keydown", (e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                    submitBtn.click();
                }
            });

            // Assemble the modal
            btnContainer.append(clearBtn, cancelBtn, submitBtn);
            modal.append(title, instructions, notice, textarea, errorDiv, btnContainer);
            updateNotice();
            // Watch the whole body: the table container may not exist yet
            tableObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
            overlay.append(modal);
            document.body.append(overlay);

            // Focus the textarea
            textarea.focus();
        });
    }

    /**
     * Entry point: show input modal and execute automation on the Melate Retro page.
     */
    async function main() {
        // Only run on the Melate Retro selection page, not on `/buy`
        if (window.location.pathname.includes("/buy")) {
            log("En la página de compra. Esperando a que elijas 'Pagar' o 'Cancelar'.");
            return;
        }

        log("Script cargado. Listo para llenar las series de Melate Retro.");

        // Wait for the page to render the grid, the table and the buttons
        if (!(await waitForPage())) {
            error(
                `La página no terminó de cargar en ${PAGE_READY_TIMEOUT_MS / 1000} s (faltan la cuadrícula de números, "Mis combinaciones" o los botones ${PAGE_BUTTONS.join("/")}). Recarga la página.`
            );
            return;
        }
        log("Página lista.");

        const input = await showInputModal();

        if (!input) {
            log("No se pegó ninguna serie. Script cancelado.");
            return;
        }

        try {
            const seriesList = parseInput(input.value);
            if (input.replace) {
                log("Reemplazando las series que ya estaban en la tabla...");
                if (!(await deleteAllCombinations())) {
                    return;
                }
            }
            const existingCount = readCombinationsTable().length;
            checkCapacity(seriesList.length, existingCount);
            log(`Series leídas: ${seriesList.length}.`);
            for (let i = 0; i < seriesList.length; i++) {
                log(`  Serie ${i + 1}: [${seriesList[i].join(", ")}]`);
            }
            await fillSeries(seriesList, existingCount);
        } catch (err) {
            error(`Error en el texto: ${err.message}`);
        }
    }

    // In Node (tests) export the pure helpers; in the browser run the script.
    if (typeof module !== "undefined" && module.exports) {
        module.exports = {
            parseInput,
            seriesKey,
            checkCapacity,
            findDuplicateSeries,
            readCombinationsTable,
            deleteAllCombinations,
            isPageReady,
            waitForPage,
            showInputModal,
            MAX_SERIES,
        };
    } else {
        main();
    }
})();
