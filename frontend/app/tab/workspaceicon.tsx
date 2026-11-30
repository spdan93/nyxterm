// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { cn, makeIconClass } from "@/util/util";
import { CSSProperties } from "react";

export const NyxTermWorkspaceIcon = "nyxterm";

// "terminal" was the default workspace icon before the NyxTerm mark existed, so saved workspaces keep showing the mark
const NyxTermIconAliases = new Set([NyxTermWorkspaceIcon, "terminal"]);

export function isNyxTermIcon(icon: string): boolean {
    return NyxTermIconAliases.has(icon);
}

export function NyxTermMark({ className, style }: { className?: string; style?: CSSProperties }) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="337 312 400 400"
            width="1em"
            height="1em"
            className={className}
            style={style}
            aria-hidden="true"
        >
            <g strokeLinecap="round">
                <line x1="392" y1="400" x2="532" y2="512" stroke="#3aa0e6" strokeWidth="30" />
                <line x1="532" y1="512" x2="392" y2="624" stroke="#3aa0e6" strokeWidth="30" />
                <line x1="580" y1="624" x2="690" y2="624" stroke="#4d86f5" strokeWidth="30" />
            </g>
            <circle cx="392" cy="400" r="40" fill="#5B63F0" />
            <circle cx="532" cy="512" r="50" fill="#22D3EE" />
            <circle cx="392" cy="624" r="40" fill="#22D3EE" />
            <circle cx="580" cy="624" r="26" fill="#22D3EE" />
            <circle cx="690" cy="624" r="32" fill="#5B63F0" />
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
