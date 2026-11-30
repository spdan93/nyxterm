#!/bin/sh
# Copyright 2026, Nodyx
# SPDX-License-Identifier: Apache-2.0
#
# Installs or updates NyxTerm on Linux from the latest GitHub release:
#   curl -fsSL https://raw.githubusercontent.com/spdan93/nyxterm/main/install.sh | sh
# On Debian/Ubuntu it adds the NyxTerm apt repository, so `sudo apt upgrade` keeps it up to date.
# Uses the .rpm on Fedora/RHEL/openSUSE and the AppImage elsewhere.
# Set NYXTERM_FORMAT=deb|rpm|appimage to choose, or NYXTERM_VERSION=0.1.0 to pin a version (skips the apt repository).

set -eu

REPO="spdan93/nyxterm"
APT_URL="https://spdan93.github.io/nyxterm"

say() { printf '%s\n' "$*"; }
fail() { printf 'nyxterm install: %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Linux" ] || fail "this script is for Linux. On macOS use Homebrew, on Windows use scoop (see INSTALL.md)."
case "$(uname -m)" in
    x86_64 | amd64) ;;
    *) fail "only x86_64 builds are published for now (this machine is $(uname -m))." ;;
esac
command -v curl >/dev/null 2>&1 || fail "curl is required."

if [ "$(id -u)" = "0" ]; then
    SUDO=""
elif command -v sudo >/dev/null 2>&1; then
    SUDO="sudo"
else
    SUDO=""
fi

format="${NYXTERM_FORMAT:-}"
if [ -z "$format" ]; then
    if command -v apt-get >/dev/null 2>&1 && command -v dpkg >/dev/null 2>&1; then
        format="deb"
    elif command -v dnf >/dev/null 2>&1 || command -v yum >/dev/null 2>&1 || command -v zypper >/dev/null 2>&1; then
        format="rpm"
    else
        format="appimage"
    fi
fi
if [ "$format" != "appimage" ] && [ -z "$SUDO" ] && [ "$(id -u)" != "0" ]; then
    say "sudo not found, installing the AppImage in ~/.local/bin instead."
    format="appimage"
fi

install_apt_repo() {
    key_file="$(mktemp)"
    if ! curl -fsSL -o "$key_file" "$APT_URL/nyxterm.gpg"; then
        rm -f "$key_file"
        return 1
    fi
    $SUDO install -d -m 0755 /etc/apt/keyrings
    $SUDO install -m 0644 "$key_file" /etc/apt/keyrings/nyxterm.gpg
    rm -f "$key_file"
    echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/nyxterm.gpg] $APT_URL stable main" | $SUDO tee /etc/apt/sources.list.d/nyxterm.list >/dev/null
    $SUDO apt-get update -o Dir::Etc::sourcelist=sources.list.d/nyxterm.list -o Dir::Etc::sourceparts=- -o APT::Get::List-Cleanup=0
    $SUDO apt-get install -y nyxterm
}

if [ "$format" = "deb" ] && [ -z "${NYXTERM_VERSION:-}" ]; then
    say "Adding the NyxTerm apt repository..."
    if install_apt_repo; then
        say "NyxTerm installed. Run 'nyxterm' or open it from your applications menu. Update with 'sudo apt update && sudo apt upgrade'."
        exit 0
    fi
    say "The apt repository is not available, installing the .deb from the release instead."
fi

if [ -n "${NYXTERM_VERSION:-}" ]; then
    api="https://api.github.com/repos/$REPO/releases/tags/v${NYXTERM_VERSION#v}"
else
    api="https://api.github.com/repos/$REPO/releases/latest"
fi
release_json="$(curl -fsSL -H 'Accept: application/vnd.github+json' "$api")" || fail "could not read the release list from GitHub."

case "$format" in
    deb) pattern='nyxterm-linux-amd64-[^"]*\.deb' ;;
    rpm) pattern='nyxterm-linux-x86_64-[^"]*\.rpm' ;;
    appimage) pattern='nyxterm-linux-x86_64-[^"]*\.AppImage' ;;
    *) fail "unknown NYXTERM_FORMAT '$format' (use deb, rpm or appimage)." ;;
esac
url="$(printf '%s' "$release_json" | grep -o "https://[^\"]*/$pattern" | head -n 1)"
[ -n "$url" ] || fail "the release has no $format package."
file_name="${url##*/}"
sums_url="${url%/*}/SHA256SUMS.txt"

tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT
say "Downloading $file_name..."
curl -fL --progress-bar -o "$tmp_dir/$file_name" "$url"

command -v sha256sum >/dev/null 2>&1 || fail "sha256sum is required to verify the download."
curl -fsSL -o "$tmp_dir/SHA256SUMS.txt" "$sums_url" || fail "could not download SHA256SUMS.txt to verify $file_name."
expected="$(grep " \*\{0,1\}$file_name\$" "$tmp_dir/SHA256SUMS.txt" | cut -d' ' -f1)"
actual="$(sha256sum "$tmp_dir/$file_name" | cut -d' ' -f1)"
[ -n "$expected" ] && [ "$expected" = "$actual" ] || fail "checksum mismatch for $file_name."
say "Checksum OK."

case "$format" in
    deb)
        $SUDO apt-get install -y "$tmp_dir/$file_name"
        ;;
    rpm)
        if command -v dnf >/dev/null 2>&1; then
            $SUDO dnf install -y "$tmp_dir/$file_name"
        elif command -v zypper >/dev/null 2>&1; then
            $SUDO zypper --non-interactive install --allow-unsigned-rpm "$tmp_dir/$file_name"
        else
            $SUDO yum install -y "$tmp_dir/$file_name"
        fi
        ;;
    appimage)
        bin_dir="$HOME/.local/bin"
        mkdir -p "$bin_dir"
        install -m 755 "$tmp_dir/$file_name" "$bin_dir/nyxterm"
        app_dir="$HOME/.local/share/applications"
        mkdir -p "$app_dir"
        cat >"$app_dir/nyxterm.desktop" <<EOF
[Desktop Entry]
Name=NyxTerm
Comment=Terminal with project explorer, Git and dashboards
Exec=$bin_dir/nyxterm %U
Terminal=false
Type=Application
Categories=Development;Utility;
EOF
        case ":$PATH:" in
            *":$bin_dir:"*) ;;
            *) say "Add $bin_dir to your PATH to run 'nyxterm' from a terminal." ;;
        esac
        ;;
esac

say "NyxTerm installed. Run 'nyxterm' or open it from your applications menu."
