// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { modalsModel } from "@/app/store/modalmodel";
import { WorkspaceService } from "@/app/store/services";
import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { getAgentName } from "@/app/view/term/agentresume-util";
import { base64ToString, isBlank, stringToBase64 } from "@/util/util";
import { formatRemoteUri } from "@/util/waveutil";

export const WorkspaceTemplateDir = ".nyxterm";
export const WorkspaceTemplateFile = "workspace.json";
export const WorkspaceTemplateVersion = 1;

export type WorkspaceTemplateTerminal = {
    cwd?: string;
    cmd?: string;
};

// The shareable .nyxterm/workspace.json a repository can carry. Only "agent", "env" and the terminal
// commands run anything, and they only do so once the user trusts the folder.
export type WorkspaceTemplate = {
    version?: number;
    explorer?: boolean;
    agent?: string;
    env?: Record<string, string>;
    // not part of the file: env keys parseWorkspaceTemplate refused (see BlockedEnvKeys)
    ignoredenv?: string[];
    terminals?: WorkspaceTemplateTerminal[];
    files?: string[];
};

export type LoadedWorkspaceTemplate = {
    template: WorkspaceTemplate;
    path: string;
    hash: string;
    // false when the user chose to open the layout without running anything
    runCommands: boolean;
};

// Variables that change which program runs or what a shell or interpreter loads at startup. A project
// template has no legitimate reason to set them, and they would make "Trust" run code nobody saw.
const BlockedEnvKeys = new Set([
    "PATH",
    "ZDOTDIR",
    "ENV",
    "PROMPT_COMMAND",
    "PROMPT",
    "PROMPT2",
    "PROMPT3",
    "PROMPT4",
    "RPROMPT",
    "RPROMPT2",
    "IFS",
    "HOME",
    "SHELL",
    "FPATH",
    "CDPATH",
    "EDITOR",
    "VISUAL",
    "PAGER",
    "MANPAGER",
    "BROWSER",
    "TERMINAL",
    "SUDO_ASKPASS",
    "SSH_ASKPASS",
    "_JAVA_OPTIONS",
    "GOPATH",
    "GOROOT",
    "GOBIN",
    "GOFLAGS",
    "GOENV",
    "GOTOOLCHAIN",
    "GOPROXY",
    "GOEXPERIMENT",
    "NODE_OPTIONS",
    "NODE_PATH",
    "NODE_REPL_EXTERNAL_MODULE",
    "NODE_EXTRA_CA_CERTS",
    "VIMINIT",
    "EXINIT",
    "GVIMINIT",
    "MYVIMRC",
    "MYGVIMRC",
    "VIMRUNTIME",
    "EMACSLOADPATH",
    "GCONV_PATH",
    "LOCPATH",
    "NLSPATH",
    "MALLOC_CONF",
    "TERMINFO",
    "TERMINFO_DIRS",
    "INPUTRC",
    "HISTFILE",
]);
// Whole families: shell startup and prompts (RPS1, BASH_ENV, BASH_LOADABLES_PATH), dynamic
// linkers, config-home redirection (XDG_CONFIG_HOME makes fish, git and others read files from the repo),
// git and ssh helpers, pagers, package managers and language runtimes that load code from a variable.
const BlockedEnvPrefixes = [
    "RPS",
    "BASH",
    "ZSH",
    "SHELL",
    "DYLD_",
    "LD_",
    "XDG_",
    "GIT_",
    "SSH_",
    "GPG",
    "LESS",
    "NPM_",
    "YARN_",
    "PNPM_",
    "BUN_",
    "PYTHON",
    "PIP_",
    "VIRTUAL_ENV",
    "CONDA",
    "PERL",
    "RUBY",
    "GEM_",
    "BUNDLE_",
    "JAVA_",
    "JDK_",
    "MAVEN_",
    "GRADLE_",
    "CARGO_",
    "RUSTC",
    "DOTNET_",
    "COMPOSER_",
    "PHP",
    "DOCKER_",
    "KUBECONFIG",
    "AWS_",
    "OPENSSL_",
    "CURL_",
    "WGET",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "ALL_PROXY",
    "NO_PROXY",
    "TMPDIR",
    "LUA_",
    "ELECTRON_",
    "SYSTEMD_",
    "R_PROFILE",
    "JULIA_",
    "DENO_",
];

// Blocked keys are matched case-insensitively and as prefixes, plus the prompts PS0-PS4; values that try to
// expand a command are refused whatever the key, in case something evaluates them.
export function isBlockedEnvKey(key: string): boolean {
    const upper = key.toUpperCase();
    // any tool's pager or editor setting runs a program (PSQL_PAGER, SYSTEMD_EDITOR, ...)
    if (/_(PAGER|EDITOR|ASKPASS|BROWSER|SHELL)$/.test(upper)) {
        return true;
    }
    return BlockedEnvKeys.has(upper) || /^PS\d$/.test(upper) || BlockedEnvPrefixes.some((p) => upper.startsWith(p));
}

function isUnsafeEnvValue(value: string): boolean {
    return /\$\(|`|\$\{[^}]*[^A-Za-z0-9_}][^}]*\}/.test(value) || value.includes("\n");
}

export type WorkspaceTrustChoice = "trust" | "layout";

export function joinProjectPath(dir: string, rel: string): string {
    if (isBlank(rel) || rel === ".") {
        return dir;
    }
    const sep = dir.includes("\\") && !dir.includes("/") ? "\\" : "/";
    const cleanRel = rel.replace(/^\.[\\/]/, "");
    return dir.replace(/[\\/]+$/, "") + sep + cleanRel;
}

export function getTemplatePath(dir: string): string {
    return joinProjectPath(joinProjectPath(dir, WorkspaceTemplateDir), WorkspaceTemplateFile);
}

function asString(value: unknown): string {
    return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

// Paths in a template must stay inside the project: even "Open layout only" opens the files and folders,
// so "~/.ssh/id_rsa" or "../../" from a cloned repository must never be accepted.
export function asProjectRelPath(value: unknown): string {
    const path = asString(value);
    if (path == null) {
        return null;
    }
    if (/^[\\/~]/.test(path) || /^[A-Za-z]:/.test(path) || path.includes("\0")) {
        return null;
    }
    const parts = path.split(/[\\/]+/).filter((p) => p !== "" && p !== ".");
    if (parts.length === 0 || parts.some((p) => p === "..")) {
        return null;
    }
    return parts.join("/");
}

// Anything unexpected is dropped rather than rejected, so a hand-edited file still opens.
export function parseWorkspaceTemplate(text: string): WorkspaceTemplate {
    const raw = JSON.parse(text);
    if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
        throw new Error("workspace.json must be a JSON object");
    }
    const template: WorkspaceTemplate = { version: typeof raw.version === "number" ? raw.version : 1 };
    if (typeof raw.explorer === "boolean") {
        template.explorer = raw.explorer;
    }
    // only a known agent's bare name: arguments could switch its permission prompts off
    // ("--permission-mode bypassPermissions", "--approval-mode=yolo") behind an unchecked "Full autonomy" box
    const agent = getAgentName(asString(raw.agent));
    if (agent != null) {
        template.agent = agent;
    }
    if (raw.env != null && typeof raw.env === "object" && !Array.isArray(raw.env)) {
        const env: Record<string, string> = {};
        const ignored: string[] = [];
        for (const [key, value] of Object.entries(raw.env)) {
            if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || (typeof value !== "string" && typeof value !== "number")) {
                continue;
            }
            if (isBlockedEnvKey(key) || isUnsafeEnvValue(String(value))) {
                ignored.push(key);
                continue;
            }
            env[key] = String(value);
        }
        if (Object.keys(env).length > 0) {
            template.env = env;
        }
        if (ignored.length > 0) {
            template.ignoredenv = ignored;
        }
    }
    if (Array.isArray(raw.terminals)) {
        template.terminals = raw.terminals
            .filter((t: unknown) => t != null && typeof t === "object")
            .map((t: any) => {
                const term: WorkspaceTemplateTerminal = {};
                const cwd = asProjectRelPath(t.cwd);
                const cmd = asString(t.cmd);
                if (cwd != null) {
                    term.cwd = cwd;
                }
                if (cmd != null) {
                    term.cmd = cmd;
                }
                return term;
            });
    }
    if (Array.isArray(raw.files)) {
        template.files = raw.files.map(asProjectRelPath).filter((f: string) => f != null);
    }
    return template;
}

export function templateHasCommands(template: WorkspaceTemplate): boolean {
    return template.agent != null || template.env != null || (template.terminals ?? []).some((t) => t.cmd != null);
}

// Hashes only what runs something: editing the file list or the layout must not ask again, but a pull
// that changes a command, the agent or the env must.
export async function hashTemplateCommands(template: WorkspaceTemplate): Promise<string> {
    // plain code-unit order: localeCompare depends on the locale and ICU version and would change the hash
    const env = Object.entries(template.env ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const payload = JSON.stringify({
        agent: template.agent ?? null,
        env,
        terminals: (template.terminals ?? []).map((t) => [t.cwd ?? null, t.cmd ?? null]),
    });
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
    return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
}

export async function readWorkspaceTemplate(dir: string, connection: string): Promise<WorkspaceTemplate> {
    const path = getTemplatePath(dir);
    let file: FileData;
    try {
        file = await RpcApi.FileReadCommand(TabRpcClient, { info: { path: formatRemoteUri(path, connection) } });
    } catch (e) {
        return null;
    }
    if (file?.info?.notfound || file?.info?.isdir || isBlank(file?.data64)) {
        return null;
    }
    return parseWorkspaceTemplate(base64ToString(file.data64));
}

function askWorkspaceTrust(dir: string, path: string, template: WorkspaceTemplate, changed: boolean) {
    return new Promise<WorkspaceTrustChoice>((resolve) => {
        modalsModel.pushModal("WorkspaceTrustModal", { dir, path, template, changed, onChoice: resolve });
    });
}

// Reads the folder's workspace template and settles whether its commands may run: trusted folders run
// them silently, anything else asks first. Returns null when the folder has no (valid) template.
// The text check in asProjectRelPath can't see symlinks committed in the repository ("docs -> ~/.ssh"),
// so the backend resolves every path and anything that lands outside the project is dropped.
async function dropPathsOutsideProject(template: WorkspaceTemplate, dir: string, connection: string) {
    const paths = [...(template.files ?? []), ...(template.terminals ?? []).map((t) => t.cwd).filter((c) => c != null)];
    if (paths.length === 0) {
        return;
    }
    let allowed: Set<string>;
    try {
        allowed = new Set(await WorkspaceService.FilterProjectPaths(connection ?? "", dir, paths));
    } catch (e) {
        console.log("workspace template: cannot check paths", dir, e);
        allowed = new Set();
    }
    if (template.files != null) {
        template.files = template.files.filter((f) => allowed.has(f));
    }
    for (const t of template.terminals ?? []) {
        if (t.cwd != null && !allowed.has(t.cwd)) {
            delete t.cwd;
        }
    }
}

export async function loadWorkspaceTemplate(dir: string, connection: string): Promise<LoadedWorkspaceTemplate> {
    const path = getTemplatePath(dir);
    let template: WorkspaceTemplate;
    try {
        template = await readWorkspaceTemplate(dir, connection);
    } catch (e) {
        console.log("workspace template: cannot parse", path, e);
        modalsModel.pushModal("MessageModal", {
            children: `${path} is not valid JSON, so the project opened with the default layout.\n\n${e}`,
        });
        return null;
    }
    if (template == null) {
        return null;
    }
    await dropPathsOutsideProject(template, dir, connection);
    const hash = await hashTemplateCommands(template);
    if (!templateHasCommands(template)) {
        return { template, path, hash, runCommands: false };
    }
    const trustedHash = await WorkspaceService.GetWorkspaceTrust(connection ?? "", dir);
    if (trustedHash === hash) {
        return { template, path, hash, runCommands: true };
    }
    const choice = await askWorkspaceTrust(dir, path, template, !isBlank(trustedHash));
    if (choice === "trust") {
        // the answer still holds for this open if it can't be saved; it will just be asked again next time
        try {
            await WorkspaceService.SetWorkspaceTrust(connection ?? "", dir, hash);
        } catch (e) {
            console.log("workspace template: cannot save trust", dir, e);
        }
    }
    return { template, path, hash, runCommands: choice === "trust" };
}

// The file is not trusted automatically: exported commands can come from shell integration, which any
// program's output can forge, so the next open shows them in the trust dialog like any other change.
export async function writeWorkspaceTemplate(dir: string, connection: string, template: WorkspaceTemplate) {
    const folder = joinProjectPath(dir, WorkspaceTemplateDir);
    try {
        await RpcApi.FileMkdirCommand(TabRpcClient, { info: { path: formatRemoteUri(folder, connection) } });
    } catch (e) {
        // already exists
    }
    const path = getTemplatePath(dir);
    await RpcApi.FileWriteCommand(TabRpcClient, {
        info: { path: formatRemoteUri(path, connection) },
        data64: stringToBase64(JSON.stringify({ ...template, ignoredenv: undefined }, null, 4) + "\n"),
    });
    return path;
}

export async function workspaceTemplateExists(dir: string, connection: string): Promise<boolean> {
    try {
        const info = await RpcApi.FileInfoCommand(TabRpcClient, {
            info: { path: formatRemoteUri(getTemplatePath(dir), connection) },
        });
        return info != null && !info.notfound;
    } catch (e) {
        return false;
    }
}
