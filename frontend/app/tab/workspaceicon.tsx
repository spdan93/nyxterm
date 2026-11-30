// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { cn, makeIconClass } from "@/util/util";
import { CSSProperties, useId } from "react";

export const NyxTermWorkspaceIcon = "nyxterm";

// "terminal" was the default workspace icon before the NyxTerm mark existed, so saved workspaces keep showing the mark
const NyxTermIconAliases = new Set([NyxTermWorkspaceIcon, "terminal"]);

export function isNyxTermIcon(icon: string): boolean {
    return NyxTermIconAliases.has(icon);
}

export function NyxTermMark({ className, style }: { className?: string; style?: CSSProperties }) {
    // gradient ids must be unique per instance, and userSpaceOnUse keeps the flat "_" stroke from losing its gradient
    const gradientId = `nyxterm-mark-${useId().replace(/:/g, "")}`;
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            width="1em"
            height="1em"
            className={className}
            style={style}
            aria-hidden="true"
        >
            <defs>
                <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="4" y1="4" x2="21" y2="20">
                    <stop offset="0" stopColor="#5B63F0" />
                    <stop offset="1" stopColor="#22D3EE" />
                </linearGradient>
            </defs>
            <g
                fill="none"
                stroke={`url(#${gradientId})`}
                strokeWidth="3.4"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <polyline points="4,4.5 12.5,12 4,19.5" />
                <line x1="15" y1="19.5" x2="21" y2="19.5" />
            </g>
            <circle cx="12.5" cy="12" r="2.9" fill="#22D3EE" />
        </svg>
    );
}

interface WorkspaceIconProps {
    icon: string;
    color?: string;
    fixedWidth?: boolean;
    defaultIcon?: string;
    className?: string;
}

export function WorkspaceIcon({ icon, color, fixedWidth, defaultIcon, className }: WorkspaceIconProps) {
    const resolvedIcon = icon || defaultIcon;
    if (isNyxTermIcon(resolvedIcon)) {
        return <NyxTermMark className={cn(fixedWidth && "w-[1.25em]", className)} />;
    }
    return <i className={cn(makeIconClass(resolvedIcon, fixedWidth), className)} style={{ color }} />;
}
