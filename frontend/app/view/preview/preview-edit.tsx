// Copyright 2025, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { globalStore } from "@/app/store/jotaiStore";
import { tryReinjectKey } from "@/app/store/keymodel";
import { CodeEditor } from "@/app/view/codeeditor/codeeditor";
import { adaptFromReactOrNativeKeyEvent, checkKeyPressed } from "@/util/keyutil";
import { fireAndForget } from "@/util/util";
import { useAtomValue, useSetAtom } from "jotai";
import type * as MonacoTypes from "monaco-editor";
import * as monaco from "monaco-editor";
import { useEffect, useState } from "react";
import type { SpecializedViewProps } from "./preview";
import { formatBlameLine, getBlameCommitForLine } from "./preview-git-util";

export const shellFileMap: Record<string, string> = {
    ".bashrc": "shell",
    ".bash_profile": "shell",
    ".bash_login": "shell",
    ".bash_logout": "shell",
    ".profile": "shell",
    ".zshrc": "shell",
    ".zprofile": "shell",
    ".zshenv": "shell",
    ".zlogin": "shell",
    ".zlogout": "shell",
    ".kshrc": "shell",
    ".cshrc": "shell",
    ".tcshrc": "shell",
    ".xonshrc": "python",
    ".shrc": "shell",
    ".aliases": "shell",
    ".functions": "shell",
    ".exports": "shell",
    ".direnvrc": "shell",
    ".vimrc": "shell",
    ".gvimrc": "shell",
};

const GotoHighlightMs = 1500;

function CodeEditPreview({ model }: SpecializedViewProps) {
    const fileContent = useAtomValue(model.fileContent);
    const setNewFileContent = useSetAtom(model.newFileContent);
    const fileInfo = useAtomValue(model.statFile);
    const fileName = fileInfo?.path || fileInfo?.name;

    const block = useAtomValue(model.blockAtom);
    const [editorVersion, setEditorVersion] = useState(0);
    const gotoLine = block?.meta?.["preview:line"];
    const gotoCol = block?.meta?.["preview:col"];
    const gotoTs = block?.meta?.["preview:gotots"];
    const blameEnabled = useAtomValue(model.blameEnabled);
    const blameData = useAtomValue(model.blameData);
    const savedContent = useAtomValue(model.fileContentSaved);
    const newContent = useAtomValue(model.newFileContent);
    const baseName = fileName ? fileName.split("/").pop() : null;
    const language = baseName && shellFileMap[baseName] ? shellFileMap[baseName] : undefined;

    function codeEditKeyDownHandler(e: WaveKeyboardEvent): boolean {
        if (checkKeyPressed(e, "Cmd:e")) {
            fireAndForget(() => model.setEditMode(false));
            return true;
        }
        if (checkKeyPressed(e, "Cmd:s") || checkKeyPressed(e, "Ctrl:s")) {
            fireAndForget(model.handleFileSave.bind(model));
            return true;
        }
        if (checkKeyPressed(e, "Cmd:r")) {
            fireAndForget(model.handleFileRevert.bind(model));
            return true;
        }
        return false;
    }

    useEffect(() => {
        model.codeEditKeyDownHandler = codeEditKeyDownHandler;
        model.refreshCallback = () => {
            globalStore.set(model.refreshVersion, (v) => v + 1);
        };
        return () => {
            model.codeEditKeyDownHandler = null;
            model.monacoRef.current = null;
            model.refreshCallback = null;
        };
    }, []);

    useEffect(() => {
        const editor = model.monacoRef.current;
        if (editor == null || !gotoLine || fileContent == null) {
            return;
        }
        const lineCount = editor.getModel()?.getLineCount() ?? gotoLine;
        const line = Math.min(Math.max(1, gotoLine), lineCount);
        editor.setPosition({ lineNumber: line, column: Math.max(1, gotoCol ?? 1) });
        editor.revealLineInCenter(line);
        const highlight = editor.createDecorationsCollection([
            { range: new monaco.Range(line, 1, line, 1), options: { isWholeLine: true, className: "nyx-goto-line" } },
        ]);
        const timer = setTimeout(() => highlight.clear(), GotoHighlightMs);
        return () => {
            clearTimeout(timer);
            highlight.clear();
        };
    }, [gotoLine, gotoCol, gotoTs, editorVersion, fileContent]);

    useEffect(() => {
        if (!blameEnabled || fileName == null) {
            globalStore.set(model.blameData, null);
            return;
        }
        fireAndForget(() => model.loadBlame());
    }, [blameEnabled, fileName, savedContent]);

    // Blame describes the file on disk, so it is hidden while there are unsaved edits (line numbers may have moved).
    const isDirty = newContent != null && newContent !== (savedContent ?? fileContent);
    useEffect(() => {
        const editor = model.monacoRef.current;
        if (editor == null || !blameEnabled || blameData == null || isDirty) {
            return;
        }
        const decorations = editor.createDecorationsCollection([]);
        const update = () => {
            const pos = editor.getPosition();
            if (pos == null) {
                decorations.clear();
                return;
            }
            const line = pos.lineNumber;
            const maxCol = editor.getModel()?.getLineMaxColumn(line) ?? 1;
            decorations.set([
                {
                    range: new monaco.Range(line, maxCol, line, maxCol),
                    options: {
                        after: {
                            content: "\u00a0\u00a0\u00a0" + formatBlameLine(getBlameCommitForLine(blameData, line)),
                            inlineClassName: "nyx-inline-blame",
                        },
                    },
                },
            ]);
        };
        update();
        const cursorDisposer = editor.onDidChangeCursorPosition(update);
        return () => {
            cursorDisposer.dispose();
            decorations.clear();
        };
    }, [blameEnabled, blameData, isDirty, editorVersion]);

    function onMount(editor: MonacoTypes.editor.IStandaloneCodeEditor, monacoApi: typeof monaco): () => void {
        model.monacoRef.current = editor;
        setEditorVersion((v) => v + 1);

        const keyDownDisposer = editor.onKeyDown((e: MonacoTypes.IKeyboardEvent) => {
            const waveEvent = adaptFromReactOrNativeKeyEvent(e.browserEvent);
            const handled = tryReinjectKey(waveEvent);
            if (handled) {
                e.stopPropagation();
                e.preventDefault();
            }
        });

        const isFocused = globalStore.get(model.nodeModel.isFocused);
        if (isFocused) {
            editor.focus();
        }

        return () => {
            keyDownDisposer.dispose();
        };
    }

    return (
        <CodeEditor
            blockId={model.blockId}
            text={fileContent}
            fileName={fileName}
            language={language}
            readonly={fileInfo.readonly}
            onChange={(text) => setNewFileContent(text)}
            onMount={onMount}
        />
    );
}

export { CodeEditPreview };
