// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { WhatsNewModal } from "@/app/modals/whatsnewmodal";
import changelogText from "../../../CHANGELOG.md?raw";
import { getEntriesSince, parseChangelog } from "../../../emain/whatsnew-util";

export function WhatsNewModalPreview() {
    const entries = getEntriesSince(parseChangelog(changelogText), "0.1.7", "0.2.0");
    return (
        <WhatsNewModal
            info={{ currentversion: "0.2.0", entries, url: "https://github.com/spdan93/nyxterm/releases/tag/v0.2.0" }}
        />
    );
}
