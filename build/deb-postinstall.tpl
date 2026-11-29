#!/bin/bash

if type update-alternatives 2>/dev/null >&1; then
    # Remove previous link if it doesn't use update-alternatives
    if [ -L '/usr/bin/nyxterm' -a -e '/usr/bin/nyxterm' -a "`readlink '/usr/bin/nyxterm'`" != '/etc/alternatives/nyxterm' ]; then
        rm -f '/usr/bin/nyxterm'
    fi
    update-alternatives --install '/usr/bin/nyxterm' 'nyxterm' '/opt/NyxTerm/nyxterm' 100 || ln -sf '/opt/NyxTerm/nyxterm' '/usr/bin/nyxterm'
else
    ln -sf '/opt/NyxTerm/nyxterm' '/usr/bin/nyxterm'
fi

chmod 4755 '/opt/NyxTerm/chrome-sandbox' || true

if hash update-mime-database 2>/dev/null; then
    update-mime-database /usr/share/mime || true
fi

if hash update-desktop-database 2>/dev/null; then
    update-desktop-database /usr/share/applications || true
fi
