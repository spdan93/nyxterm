// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { getSettingsKeyAtom } from "@/app/store/global";
import { globalStore } from "@/app/store/jotaiStore";
import * as jotai from "jotai";
import { OfficeTexts } from "./office";
import { OfficeServerTexts } from "./officeserver";

export type AppLanguage = "en" | "pt" | "es";

// The English text is the key, and {0}, {1} are the values inside it.
export type Texts = Record<string, { pt: string; es: string }>;

export const Languages: { key: AppLanguage; label: string }[] = [
    { key: "en", label: "English" },
    { key: "pt", label: "Português" },
    { key: "es", label: "Español" },
];

const SettingsTexts: Texts = {
    "The Office follows the real time. Otherwise its day goes by in 30 minutes.": {
        pt: "O Office segue a hora real. Desligado, o dia dele passa em 30 minutos.",
        es: "La Office sigue la hora real. Si está apagado, su día pasa en 30 minutos.",
    },
    Language: { pt: "Idioma", es: "Idioma" },
    "For now it changes the Office. The other screens come later.": {
        pt: "Por enquanto muda o Office. As outras telas vêm depois.",
        es: "Por ahora cambia la Office. Las demás pantallas vendrán después.",
    },
};

const AllTexts: Texts = { ...OfficeServerTexts, ...OfficeTexts, ...SettingsTexts };

export function resolveLanguage(setting: string): AppLanguage {
    return Languages.find((item) => item.key === setting)?.key ?? "en";
}

export const languageAtom: jotai.Atom<AppLanguage> = jotai.atom((get) =>
    resolveLanguage(get(getSettingsKeyAtom("app:language")))
);

export function getLanguage(): AppLanguage {
    return globalStore.get(languageAtom);
}

function fillIn(text: string, values: (string | number)[]): string {
    // a text without values can be the user's own, where {0} means {0}
    if (values.length === 0) {
        return text;
    }
    return text.replace(/\{(\d)\}/g, (_, index) => String(values[Number(index)] ?? ""));
}

export function translate(language: AppLanguage, text: string, values: (string | number)[] = []): string {
    const known = language !== "en" && Object.hasOwn(AllTexts, text ?? "");
    return fillIn(known ? AllTexts[text][language] : (text ?? ""), values);
}

type Pattern = { text: string; regexp: RegExp; order: string[] };

function makePattern(text: string): Pattern {
    const order: string[] = [];
    const source = text
        .split(/\{(\d)\}/)
        .map((part, i) => {
            if (i % 2 === 0) {
                return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            }
            order.push(part);
            return "([\\s\\S]*?)";
        })
        .join("");
    return { text, regexp: new RegExp(`^${source}$`), order };
}

// the ones with the most words of their own first, because "{0} after {1} rounds." also fits longer texts
const Patterns: Pattern[] = Object.keys(OfficeServerTexts)
    .filter((text) => text.includes("{0}"))
    .sort((a, b) => b.length - a.length)
    .map(makePattern);

// For whole sentences that the server wrote in English with the values already in them. What isn't known, such as
// the error of another program, stays as it is.
export function translateMessage(language: AppLanguage, text: string): string {
    if (language === "en" || !text) {
        return text;
    }
    if (Object.hasOwn(AllTexts, text)) {
        return AllTexts[text][language];
    }
    for (const pattern of Patterns) {
        const match = pattern.regexp.exec(text);
        if (match == null) {
            continue;
        }
        const values: string[] = [];
        pattern.order.forEach((index, i) => (values[Number(index)] = translateMessage(language, match[i + 1])));
        return translate(language, pattern.text, values);
    }
    if (!text.includes("\n")) {
        return text;
    }
    return text
        .split("\n")
        .map((line) => translateMessage(language, line))
        .join("\n");
}

// These read the language of the moment. A component that uses them has to follow languageAtom, itself or through a
// parent, to change with it.
export function t(text: string, ...values: (string | number)[]): string {
    return translate(getLanguage(), text, values);
}

export function tMessage(text: string): string {
    return translateMessage(getLanguage(), text);
}

export function formatDecimal(value: number, digits: number): string {
    return value.toLocaleString(getLanguage(), {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
        useGrouping: false,
    });
}
