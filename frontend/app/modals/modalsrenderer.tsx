// Copyright 2025, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { ClientModel } from "@/app/store/client-model";
import { globalStore } from "@/app/store/jotaiStore";
import * as services from "@/store/services";
import { atoms } from "@/store/global";
import { modalsModel } from "@/store/modalmodel";
import { fireAndForget } from "@/util/util";
import * as jotai from "jotai";
import { useEffect } from "react";
import { getModalComponent } from "./modalregistry";

const ModalsRenderer = () => {
    const clientData = jotai.useAtomValue(ClientModel.getInstance().clientAtom);
    const [modals] = jotai.useAtom(modalsModel.modalsAtom);
    const rtn: React.ReactElement[] = [];
    for (const modal of modals) {
        const ModalComponent = getModalComponent(modal.displayName);
        if (ModalComponent) {
            rtn.push(<ModalComponent key={modal.displayName} {...modal.props} />);
        }
    }
    // NyxTerm has no terms-of-service or onboarding flow; the backend still gates some
    // first-run behavior on tosagreed, so we accept it silently on first launch.
    useEffect(() => {
        if (clientData == null || clientData.tosagreed) {
            return;
        }
        fireAndForget(() => services.ClientService.AgreeTos());
    }, [clientData]);
    useEffect(() => {
        globalStore.set(atoms.modalOpen, rtn.length > 0);
    }, [rtn]);

    return <>{rtn}</>;
};

export { ModalsRenderer };
