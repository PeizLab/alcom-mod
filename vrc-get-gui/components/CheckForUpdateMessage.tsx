import React, { useState } from "react";
import { ExternalLink } from "@/components/ExternalLink";
import { Button } from "@/components/ui/button";
import { DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { assertNever } from "@/lib/assert-never";
import type { CheckForUpdateResponse } from "@/lib/bindings";
import { commands } from "@/lib/bindings";
import { callAsyncCommand } from "@/lib/call-async-command";
import type { DialogContext } from "@/lib/dialog";
import globalInfo from "@/lib/global-info";
import { tc } from "@/lib/i18n";

type ConfirmStatus =
	| {
			state: "confirming";
	  }
	| {
			state: "downloading";
			total: number;
			downloaded: number;
	  }
	| { state: "failed" }
	| {
			state: "waitingForRelaunch";
	  };

export function CheckForUpdateMessage({
	response,
	dialog,
}: {
	response: CheckForUpdateResponse;
	dialog: DialogContext<boolean>;
}) {
	const [confirmStatus, setConfirmStatus] = useState<ConfirmStatus>({
		state: "confirming",
	});

	const startDownload = async () => {
		setConfirmStatus({ state: "downloading", downloaded: 0, total: 100 });
		try {
			const [, promise] = callAsyncCommand(
				commands.utilInstallAndUpgrade,
				[response.version],
				(progress) => {
					switch (progress.type) {
						case "DownloadProgress":
							if (progress.total != null) {
								// likely: there is known total size by Content-Length header
								const { total, received } = progress;
								setConfirmStatus((s) => {
									if (s.state !== "downloading") return s;
									return {
										...s,
										downloaded: s.downloaded + received,
										total: total,
									};
								});
							} else {
								// unlikely: there is no Content-Length header

								// this data is based on previous releases.
								const estimatedTotalSize: number = {
									WindowsNT: 6 * 1000 * 1000,
									Linux: 90 * 1000 * 1000,
									Darwin: 20 * 1000 * 1000,
								}[globalInfo.osType];

								const { received } = progress;

								setConfirmStatus((s) => {
									if (s.state !== "downloading") return s;
									const downloadNew = s.downloaded + received;
									return {
										...s,
										downloaded:
											downloadNew > estimatedTotalSize
												? estimatedTotalSize
												: downloadNew,
										total: estimatedTotalSize,
									};
								});
							}
							break;
						case "DownloadComplete":
							setConfirmStatus({ state: "waitingForRelaunch" });
							break;
						default:
							assertNever(progress);
					}
				},
			);
			await promise;
		} catch (e) {
			console.error("ALCOM Unofficial update failed", e);
			setConfirmStatus({ state: "failed" });
		}
	};

	const openDownloadPage = async () => {
		await commands.utilOpenUrl("https://github.com/PeizLab/alcom-mod/releases");
	};
	const title =
		"ALCOM Unofficial " +
		(globalInfo.language.startsWith("zh") ? "更新" : "Update");
	const zh = globalInfo.language.startsWith("zh");

	switch (confirmStatus.state) {
		case "confirming": {
			const withDownloadButton = response.updater_status === "Updatable";
			const message = zh
				? "PeizLab 的非官方版本有更新可用。"
				: "An update is available for the unofficial edition maintained by PeizLab.";
			const reason =
				response.updater_status === "NotUpdatable"
					? zh
						? "当前程序目录无法写入，请下载新版后手动替换。"
						: "The current folder is not writable. Download the new release to update manually."
					: zh
						? "此版本无法自动更新，请在下载页手动更新。"
						: "Automatic updates are unavailable for this build. Download the new release to update manually.";

			return (
				<>
					<DialogTitle>{title}</DialogTitle>
					<div>
						<p>{message}</p>
						{!withDownloadButton && <p>{reason}</p>}
						<p>
							{tc("check update:dialog:current version")}{" "}
							{response.current_version}
						</p>
						<p>
							{tc("check update:dialog:latest version")}{" "}
							{response.latest_version}
						</p>
						<h3>{tc("check update:dialog:changelog")}</h3>
						<p className={"whitespace-pre-wrap"}>
							<LinkedText
								text={
									response.update_description ?? "no description is provided"
								}
							/>
						</p>
					</div>
					<DialogFooter className={"gap-2"}>
						<Button onClick={() => dialog.close(false)}>
							{tc("check update:dialog:dismiss")}
						</Button>
						{withDownloadButton && (
							<Button onClick={startDownload}>
								{zh ? "更新并重启" : "Update and restart"}
							</Button>
						)}
						{!withDownloadButton && (
							<Button onClick={openDownloadPage}>
								{tc("check update:dialog:open download page")}
							</Button>
						)}
					</DialogFooter>
				</>
			);
		}
		case "failed":
			return (
				<>
					<DialogTitle>{title}</DialogTitle>
					<p>
						{zh
							? "无法完成自动更新。请在 PeizLab 的发布页手动下载非官方版。"
							: "Automatic update failed. Download the unofficial edition from PeizLab's releases."}
					</p>
					<DialogFooter className="gap-2">
						<Button onClick={() => dialog.close(false)}>
							{tc("check update:dialog:dismiss")}
						</Button>
						<Button onClick={openDownloadPage}>
							{tc("check update:dialog:open download page")}
						</Button>
					</DialogFooter>
				</>
			);
		case "downloading":
			return (
				<>
					<DialogTitle>{title}</DialogTitle>
					<div>
						<p>{tc("check update:dialog:downloading...")}</p>
						<Progress
							value={confirmStatus.downloaded}
							max={confirmStatus.total}
						/>
					</div>
				</>
			);
		case "waitingForRelaunch":
			return (
				<>
					<DialogTitle>{title}</DialogTitle>
					<div>
						<p>{tc("check update:dialog:relaunching...")}</p>
					</div>
				</>
			);
	}
}

const LinkedText = React.memo(({ text }: { text: string }) => {
	const urlRegex =
		/https:\/\/[a-zA-Z0-9]+(?:\.[a-zA-Z0-9]+)+\/[a-zA-Z0-9$\-_.+!*'()%/?#]*/g;
	const components: React.ReactNode[] = [];
	let lastMatchEnd = 0;
	for (const match of text.matchAll(urlRegex)) {
		const leading = text.substring(lastMatchEnd, match.index);
		components.push(leading);
		components.push(<ExternalLink href={match[0]}>{match[0]}</ExternalLink>);
		lastMatchEnd = match.index + match[0].length;
	}
	components.push(text.substring(lastMatchEnd));

	return React.createElement(React.Fragment, {}, components);
});
