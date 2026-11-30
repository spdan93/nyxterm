#!/bin/sh
# Copyright 2026, NyxTerm contributors
# SPDX-License-Identifier: Apache-2.0
#
# Builds a signed apt repository (the GitHub Pages site) from .deb files.
# Usage: build/scripts/make-apt-repo.sh <output-dir> <gpg-key-id> <file.deb>...
# Needs apt-ftparchive (apt-utils) and the private key already imported into gpg.
# Set GPG_PASSPHRASE if the key has one.

set -eu

[ $# -ge 3 ] || { echo "usage: $0 <output-dir> <gpg-key-id> <file.deb>..." >&2; exit 1; }
out="$1"
key="$2"
shift 2

dist="dists/stable"
pool="pool/main/n/nyxterm"
mkdir -p "$out/$pool" "$out/$dist/main/binary-amd64"
for deb in "$@"; do
    cp "$deb" "$out/$pool/"
done

sign() {
    if [ -n "${GPG_PASSPHRASE:-}" ]; then
        printf '%s' "$GPG_PASSPHRASE" | gpg --batch --yes --pinentry-mode loopback --passphrase-fd 0 --local-user "$key" "$@"
    else
        gpg --batch --yes --local-user "$key" "$@"
    fi
}

cd "$out"
apt-ftparchive packages pool >"$dist/main/binary-amd64/Packages"
gzip -9 -n -k -f "$dist/main/binary-amd64/Packages"
apt-ftparchive \
    -o APT::FTPArchive::Release::Origin=NyxTerm \
    -o APT::FTPArchive::Release::Label=NyxTerm \
    -o APT::FTPArchive::Release::Suite=stable \
    -o APT::FTPArchive::Release::Codename=stable \
    -o APT::FTPArchive::Release::Architectures=amd64 \
    -o APT::FTPArchive::Release::Components=main \
    -o APT::FTPArchive::Release::Description="NyxTerm" \
    release "$dist" >"$dist/Release.tmp"
mv "$dist/Release.tmp" "$dist/Release"
sign --clearsign -o "$dist/InRelease" "$dist/Release"
sign --armor --detach-sign -o "$dist/Release.gpg" "$dist/Release"

gpg --batch --yes --export "$key" >nyxterm.gpg
gpg --batch --yes --armor --export "$key" >nyxterm.asc

cat >index.html <<'EOF'
<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><title>NyxTerm apt</title></head>
<body style="font-family: system-ui, sans-serif; max-width: 720px; margin: 40px auto; padding: 0 16px">
<h1>Repositório apt do NyxTerm</h1>
<p>Ubuntu/Debian (amd64):</p>
<pre>curl -fsSL https://raw.githubusercontent.com/spdan93/nyxterm/main/install.sh | sh</pre>
<p>Instruções completas: <a href="https://github.com/spdan93/nyxterm/blob/main/INSTALL.md">INSTALL.md</a></p>
</body>
</html>
EOF
touch .nojekyll
echo "apt repository written to $out"
