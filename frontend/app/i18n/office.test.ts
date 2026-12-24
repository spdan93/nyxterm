// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { assert, describe, it } from "vitest";
import { translate, translateMessage, type Texts } from "./i18n";
import { OfficeTexts } from "./office";
import { OfficeServerTexts } from "./officeserver";

const Root = join(__dirname, "../../..");
const GoString = /"((?:[^"\\\n]|\\.)*)"/g;

// the same in every language
const SameEverywhere = [
    "CEO - Product Owner - Planner",
    "Product Owner - Planner",
    "Developer",
    "Developer - TL",
    "Reviewer - QA",
    "Project Manager",
    "Frontend Design - UI/UX",
    "CTO",
    "CPO",
    "CMO",
    "COO",
    "NyxTerm Office",
];

function readSources(dir: string, pattern: RegExp): string {
    return readdirSync(join(Root, dir))
        .filter((name) => pattern.test(name) && !name.includes("test"))
        .map((name) => readFileSync(join(Root, dir, name), "utf8"))
        .join("\n");
}

function toKey(goText: string): string {
    let index = 0;
    const json = goText.replace(/\\x/g, "\\u00").replace(/\\([^"\\/bfnrtu])/g, "$1");
    return JSON.parse(`"${json}"`).replace(/%(?:\.\d)?[sdvqwf]/g, () => `{${index++}}`);
}

function getStrings(source: string): string[] {
    return [...source.matchAll(GoString)].map((match) => toKey(match[1]));
}

const goSource = readSources("pkg/office", /\.go$/).replace(/" \+\n\s*"/g, "");
const viewSource = readSources("frontend/app/view/office", /\.tsx?$/);

describe("office texts", () => {
    it("have the same values in every language", () => {
        const getValues = (text: string) => (text.match(/\{\d\}/g) ?? []).sort().join();
        for (const [text, { pt, es }] of Object.entries<Texts[string]>({ ...OfficeTexts, ...OfficeServerTexts })) {
            assert.equal(getValues(pt), getValues(text), pt);
            assert.equal(getValues(es), getValues(text), es);
        }
    });

    it("of the server still exist in the Go code", () => {
        const known = new Set(getStrings(goSource));
        // the end of a sentence that starts with a variable
        const isSuffix = (text: string) => text.startsWith("{0} ") && known.has(text.slice(3));
        assert.deepEqual(
            Object.keys(OfficeServerTexts).filter((text) => !known.has(text) && !isSuffix(text)),
            []
        );
    });

    it("of the server that the user reads are translated", () => {
        const shown = goSource
            .split("\n")
            .filter((line) =>
                /addLog\(run, from(Office|User)|\.interrupt\(|agentFailed\(|programFailed\(|launchFailed\(|enterStuck\(|enterCorrection\(|callLeader\(|\.Interrupted = |rtn\.Error = |stopAll\(|park\(|\breason :?= |question :?= "/.test(
                    line
                )
            )
            // the feedback for the developer comes after the reason
            .map((line) => (line.includes("enterCorrection(") ? line.split('", ')[0] + '"' : line))
            .flatMap(getStrings);
        const profiles = [
            ...goSource.matchAll(/\b(?:Title|Motto|When|Does|Gives|Never|Persona):\s*("(?:[^"\\\n]|\\.)*")/g),
        ];
        const texts = [...shown, ...profiles.flatMap((match) => getStrings(match[1]))]
            .map((text) => (text.startsWith(" ") ? `{0}${text}` : text))
            .filter((text) => /[a-z]{2}/.test(text) && !SameEverywhere.includes(text));
        assert.isAbove(texts.length, 100);
        assert.deepEqual(
            texts.filter((text) => !(text in OfficeServerTexts)),
            []
        );
    });

    it("of the screen are translated", () => {
        const direct = [...viewSource.matchAll(/\bt\(\s*("(?:[^"\\\n]|\\.)*")/g)];
        const labels = [...viewSource.matchAll(/\b(?:label|hint|placeholder): ("(?:[^"\\\n]|\\.)*")/g)];
        const texts = [...direct, ...labels].map((match) => JSON.parse(match[1]));
        assert.isAbove(texts.length, 150);
        assert.deepEqual(
            texts.filter((text) => !(text in OfficeTexts)),
            []
        );
    });

    it("of the screen are still used", () => {
        const used = new Set(getStrings(viewSource));
        const names = new Set([...viewSource.matchAll(/^\s+\w+: "([^"]+)",$/gm)].map((match) => match[1]));
        assert.deepEqual(
            Object.keys(OfficeTexts).filter((text) => !used.has(text) && !names.has(text)),
            []
        );
    });

    it("aren't written straight into the page", () => {
        const loose = viewSource
            .split("\n")
            .filter((line) => /^\s+[A-Z][a-z]+( [A-Za-z]|$)/.test(line) || />\s*[A-Z][a-z]+[^<>{}=;()]*<\//.test(line));
        assert.deepEqual(
            loose.map((line) => line.trim()).filter((line) => line !== "Terminal"),
            []
        );
    });
});

describe("translate", () => {
    it("fills in the values", () => {
        assert.equal(translate("pt", "{0} of {1}", [2, 3]), "2 de 3");
        assert.equal(translate("en", "{0} of {1}", [2, 3]), "2 of 3");
    });

    it("leaves the user's own text alone", () => {
        assert.equal(translate("pt", "Use {0} here"), "Use {0} here");
        assert.equal(translate("pt", "toString"), "toString");
    });
});

describe("translateMessage", () => {
    it("translates the parts of a sentence too", () => {
        assert.equal(
            translateMessage("pt", "The tests still fail after 3 rounds. I stopped here so you can decide."),
            "Os testes ainda falham depois de 3 rodadas. Parei aqui para você decidir."
        );
        assert.equal(
            translateMessage("es", "Nina & Otto still ask for changes after a correction, so the CTO decides."),
            "Nina & Otto siguen pidiendo cambios después de una corrección, así que decide CTO."
        );
    });

    it("keeps what came from another program", () => {
        assert.equal(
            translateMessage("pt", "The setup command (npm ci) failed:\nnpm ERR! {0} code 1\nnpm ERR! path"),
            "O comando de preparação (npm ci) falhou:\nnpm ERR! {0} code 1\nnpm ERR! path"
        );
        assert.equal(translateMessage("pt", "fatal: not a tree"), "fatal: not a tree");
    });

    it("translates several problems, one per line", () => {
        assert.equal(
            translateMessage("pt", "Beto had to stop.\nThe terminal of Teo was closed."),
            "Beto teve que parar.\nO terminal de Teo foi fechado."
        );
    });
});
