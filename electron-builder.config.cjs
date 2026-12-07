const { Arch } = require("electron-builder");
const pkg = require("./package.json");
const fs = require("fs");
const path = require("path");

// Builds are unsigned until NyxTerm has an Apple Developer ID and a Windows code-signing certificate.
// See INSTALL.md for how the team installs unsigned builds.
const windowsShouldSign = !!process.env.SM_CODE_SIGNING_CERT_SHA1_HASH;

/**
 * @type {import('electron-builder').Configuration}
 * @see https://www.electron.build/configuration/configuration
 */
const config = {
    appId: pkg.build.appId,
    productName: pkg.productName,
    executableName: pkg.productName,
    artifactName: "${productName}-${platform}-${arch}-${version}.${ext}",
    npmRebuild: false,
    nodeGypRebuild: false,
    electronCompile: false,
    // without these, any local process could run code as NyxTerm (and inherit the macOS permissions granted to it)
    electronFuses: {
        runAsNode: false,
        enableNodeOptionsEnvironmentVariable: false,
        enableNodeCliInspectArguments: false,
        onlyLoadAppFromAsar: true,
    },
    files: [
        {
            from: "./dist",
            to: "./dist",
            filter: ["**/*", "!bin/*", "bin/nyxtermsrv.${arch}*", "bin/wsh*"],
        },
        {
            from: ".",
            to: ".",
            filter: ["package.json"],
        },
        "!node_modules", // We don't need electron-builder to package in Node modules as Vite has already bundled any code that our program is using.
    ],
    directories: {
        output: "make",
    },
    // without this electron-builder infers a GitHub feed from the git remote and writes app-update.yml, which turns on
    // electron-updater; unsigned builds can't auto-install, so emain/releasecheck.ts only announces new versions instead
    publish: null,
    // the Apache 2.0 license requires shipping the license and the upstream NOTICE with every binary
    extraResources: [
        { from: "LICENSE", to: "LICENSE" },
        { from: "NOTICE", to: "NOTICE" },
    ],
    asarUnpack: [
        "dist/bin/**/*", // nyxtermsrv and wsh binaries
        "dist/schema/**/*", // schema files for Monaco editor
    ],
    mac: {
        target: [
            {
                target: "zip",
                arch: ["arm64", "x64"],
            },
            {
                target: "dmg",
                arch: ["arm64", "x64"],
            },
        ],
        category: "public.app-category.developer-tools",
        // "-" is an ad-hoc signature: without any signature Apple Silicon reports the app as "damaged" instead of
        // showing the usual unidentified-developer prompt. Set NYXTERM_MAC_IDENTITY once we have a Developer ID.
        identity: process.env.NYXTERM_MAC_IDENTITY || "-",
        minimumSystemVersion: "10.15.0",
        mergeASARs: true,
        singleArchFiles: "**/dist/bin/nyxtermsrv.*",
        entitlements: "build/entitlements.mac.plist",
        entitlementsInherit: "build/entitlements.mac.plist",
        extendInfo: {
            // lets Finder's "Open With" and drops on the Dock icon hand folders and files to the app (emain-openpath.ts)
            CFBundleDocumentTypes: [
                {
                    CFBundleTypeName: "Folder",
                    CFBundleTypeRole: "Viewer",
                    LSHandlerRank: "Alternate",
                    LSItemContentTypes: ["public.folder"],
                },
                {
                    CFBundleTypeName: "Document",
                    CFBundleTypeRole: "Editor",
                    LSHandlerRank: "Alternate",
                    LSItemContentTypes: ["public.data"],
                },
            ],
            NSContactsUsageDescription: "A CLI application running in NyxTerm wants to use your contacts.",
            NSRemindersUsageDescription: "A CLI application running in NyxTerm wants to use your reminders.",
            NSLocationWhenInUseUsageDescription:
                "A CLI application running in NyxTerm wants to use your location information while active.",
            NSLocationAlwaysUsageDescription:
                "A CLI application running in NyxTerm wants to use your location information, even in the background.",
            NSCameraUsageDescription: "A CLI application running in NyxTerm wants to use the camera.",
            NSMicrophoneUsageDescription: "A CLI application running in NyxTerm wants to use your microphone.",
            NSCalendarsUsageDescription: "A CLI application running in NyxTerm wants to use Calendar data.",
            NSLocationUsageDescription: "A CLI application running in NyxTerm wants to use your location information.",
            NSAppleEventsUsageDescription: "A CLI application running in NyxTerm wants to use AppleScript.",
        },
    },
    linux: {
        artifactName: "${name}-${platform}-${arch}-${version}.${ext}",
        category: "TerminalEmulator",
        maintainer: "Nodyx <50886217+spdan93@users.noreply.github.com>",
        executableName: pkg.name,
        target: ["zip", "deb", "rpm", "AppImage"],
        synopsis: pkg.description,
        description: null,
        desktop: {
            entry: {
                Name: pkg.productName,
                Comment: pkg.description,
                Keywords: "developer;terminal;emulator;",
                Categories: "Development;Utility;",
                // lists NyxTerm under "Open With" for folders in every file manager
                MimeType: "inode/directory;",
            },
        },
        executableArgs: ["--enable-features", "UseOzonePlatform", "--ozone-platform-hint", "auto"], // Hint Electron to use Ozone abstraction layer for native Wayland support
    },
    deb: {
        afterInstall: "build/deb-postinstall.tpl",
    },
    nsis: {
        // removes the "Open with NyxTerm" registry keys the app writes (emain-oscontextmenu.ts)
        include: "build/installer.nsh",
    },
    win: {
        target: ["nsis", "msi", "zip"],
        signtoolOptions: windowsShouldSign && {
            signingHashAlgorithms: ["sha256"],
            publisherName: process.env.NYXTERM_WIN_PUBLISHER_NAME,
            certificateSubjectName: process.env.NYXTERM_WIN_PUBLISHER_NAME,
            certificateSha1: process.env.SM_CODE_SIGNING_CERT_SHA1_HASH,
        },
    },
    appImage: {
        license: "LICENSE",
    },
    rpm: {
        // this should remove /usr/lib/.build-id/ links which can conflict with other electron apps like slack
        fpm: ["--rpm-rpmbuild-define", "_build_id_links none"],
    },
    afterPack: (context) => {
        // This is a workaround to restore file permissions to the nyxtermsrv binaries on macOS after packaging the universal binary.
        if (context.electronPlatformName === "darwin" && context.arch === Arch.universal) {
            const packageBinDir = path.resolve(
                context.appOutDir,
                `${pkg.productName}.app/Contents/Resources/app.asar.unpacked/dist/bin`
            );

            // Reapply file permissions to the nyxtermsrv binaries in the final app package
            fs.readdirSync(packageBinDir, {
                recursive: true,
                withFileTypes: true,
            })
                .filter((f) => f.isFile() && f.name.startsWith("nyxtermsrv"))
                .forEach((f) => fs.chmodSync(path.resolve(f.parentPath ?? f.path, f.name), 0o755)); // 0o755 corresponds to -rwxr-xr-x
        }
    },
};

module.exports = config;
