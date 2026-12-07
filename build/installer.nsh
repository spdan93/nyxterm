; Copyright 2026, Nodyx
; SPDX-License-Identifier: Apache-2.0

; The app writes "Open with NyxTerm" into the user's registry on start (emain/emain-oscontextmenu.ts);
; the installer only cleans it up, so an uninstall doesn't leave a menu entry pointing at a missing exe.
!macro customUnInstall
    ${ifNot} ${isUpdated}
        DeleteRegKey HKCU "Software\Classes\*\shell\NyxTerm"
        DeleteRegKey HKCU "Software\Classes\Directory\shell\NyxTerm"
        DeleteRegKey HKCU "Software\Classes\Directory\Background\shell\NyxTerm"
    ${endIf}
!macroend
