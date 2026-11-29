// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import Logo from "@/app/asset/logo.svg";
import { atoms } from "@/app/store/global";
import { modalsModel } from "@/app/store/modalmodel";
import { isDev } from "@/util/isdev";
import { useAtomValue } from "jotai";
import { Modal } from "./modal";

interface AboutModalVProps {
    versionString: string;
    onClose: () => void;
}

const AboutModalV = ({ versionString, onClose }: AboutModalVProps) => {
    const currentDate = new Date();

    return (
        <Modal className="pt-[34px] pb-[34px] overflow-hidden w-[450px]" onClose={onClose}>
            <div className="absolute inset-0 bg-gradient-to-br from-accent/[0.25] via-transparent to-accent/[0.05] pointer-events-none rounded-[10px]" />
            <div className="flex flex-col gap-[26px] w-full relative z-10">
                <div className="flex flex-col items-center justify-center gap-4 self-stretch w-full text-center">
                    <Logo />
                    <div className="text-[25px]">NyxTerm</div>
                    <div className="leading-5">Terminal with project explorer, Git and dashboards</div>
                </div>
                <div className="items-center gap-4 self-stretch w-full text-center">Version {versionString}</div>
                <div className="self-stretch w-full text-center text-secondary text-[12px] leading-5">
                    Based on Wave Terminal by Command Line Inc.,
                    <br />
                    licensed under the Apache License 2.0.
                </div>
                <div className="items-center gap-4 self-stretch w-full text-center">
                    &copy; {currentDate.getFullYear()} Nodyx
                </div>
            </div>
        </Modal>
    );
};

AboutModalV.displayName = "AboutModalV";

const AboutModal = () => {
    const fullConfig = useAtomValue(atoms.fullConfigAtom);
    const versionString = `${fullConfig?.version ?? ""} (${isDev() ? "dev-" : ""}${fullConfig?.buildtime ?? ""})`;

    return (
<AboutModalV versionString={versionString} onClose={() => modalsModel.popModal()} />
    );
};

AboutModal.displayName = "AboutModal";

export { AboutModal, AboutModalV };
