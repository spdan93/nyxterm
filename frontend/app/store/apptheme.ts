// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { getSettingsKeyAtom } from "@/app/store/global";
import { globalStore } from "@/app/store/jotaiStore";
import * as jotai from "jotai";

export type AppThemeName = "dark" | "light";

export const NodyxDarkTermTheme = "nodyx-dark";
export const NodyxLightTermTheme = "nodyx-light";
export const MonacoDarkTheme = "wave-theme-dark";
export const MonacoLightTheme = "wave-theme-light";

const LightMediaQuery = "(prefers-color-scheme: light)";

function getSystemPrefersLight(): boolean {
    return typeof window !== "undefined" && window.matchMedia?.(LightMediaQuery).matches;
}

export const systemPrefersLightAtom = jotai.atom<boolean>(getSystemPrefersLight()) as jotai.PrimitiveAtom<boolean>;

export function resolveAppTheme(setting: string, systemPrefersLight: boolean): AppThemeName {
    if (setting === "light") {
        return "light";
    }
    if (setting === "system") {
        return systemPrefersLight ? "light" : "dark";
    }
    return "dark";
}

export const appThemeAtom: jotai.Atom<AppThemeName> = jotai.atom((get) =>
    resolveAppTheme(get(getSettingsKeyAtom("app:theme")), get(systemPrefersLightAtom))
);

export function defaultTermThemeFor(appTheme: AppThemeName): string {
    return appTheme === "light" ? NodyxLightTermTheme : NodyxDarkTermTheme;
}

let systemListenerInstalled = false;

function installSystemThemeListener() {
    if (systemListenerInstalled || typeof window === "undefined" || window.matchMedia == null) {
        return;
    }
    systemListenerInstalled = true;
    window
        .matchMedia(LightMediaQuery)
        .addEventListener("change", (e) => globalStore.set(systemPrefersLightAtom, e.matches));
}

let currentAppTheme: AppThemeName = "dark";
let monacoThemeSetter: (monacoTheme: string) => void = null;

export function getMonacoThemeName(): string {
    return currentAppTheme === "light" ? MonacoLightTheme : MonacoDarkTheme;
}

// Monaco is loaded lazily (see lazyeditors.tsx), so it registers its theme setter here once it loads instead
// of this module importing it.
export function registerMonacoThemeSetter(setter: (monacoTheme: string) => void) {
    monacoThemeSetter = setter;
    setter(getMonacoThemeName());
}

// The light theme is CSS variable overrides keyed off data-theme on <html>; Monaco's theme is global so it
// is switched here as well.
export function applyAppTheme(theme: AppThemeName) {
    installSystemThemeListener();
    currentAppTheme = theme;
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    monacoThemeSetter?.(getMonacoThemeName());
}
