// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import type { CodeEditor as CodeEditorType } from "@/app/view/codeeditor/codeeditor";
import type { DiffViewer as DiffViewerType } from "@/app/view/codeeditor/diffviewer";
import type { CodeEditPreview as CodeEditPreviewType } from "@/app/view/preview/preview-edit";
import * as React from "react";

// Monaco is several MB of JS. Every tab is its own renderer, so importing it statically made every tab (and
// every warm spare) load and parse it at startup even if it never opens an editor. These wrappers pull it
// in the first time an editor is actually rendered.

const CodeEditorLazy = React.lazy(() =>
    import("@/app/view/codeeditor/codeeditor").then((m) => ({ default: m.CodeEditor }))
);
const DiffViewerLazy = React.lazy(() =>
    import("@/app/view/codeeditor/diffviewer").then((m) => ({ default: m.DiffViewer }))
);
const CodeEditPreviewLazy = React.lazy(() =>
    import("@/app/view/preview/preview-edit").then((m) => ({ default: m.CodeEditPreview }))
);

export function CodeEditor(props: React.ComponentProps<typeof CodeEditorType>) {
    return (
        <React.Suspense fallback={null}>
            <CodeEditorLazy {...props} />
        </React.Suspense>
    );
}

export function DiffViewer(props: React.ComponentProps<typeof DiffViewerType>) {
    return (
        <React.Suspense fallback={null}>
            <DiffViewerLazy {...props} />
        </React.Suspense>
    );
}

export function CodeEditPreview(props: React.ComponentProps<typeof CodeEditPreviewType>) {
    return (
        <React.Suspense fallback={null}>
            <CodeEditPreviewLazy {...props} />
        </React.Suspense>
    );
}
