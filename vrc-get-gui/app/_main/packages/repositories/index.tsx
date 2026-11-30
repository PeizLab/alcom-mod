"use client";

import {
	type CollisionDetection,
	closestCenter,
	DndContext,
	type DragEndEvent,
	type DragOverEvent,
	DragOverlay,
	type DragStartEvent,
	defaultDropAnimation,
	defaultDropAnimationSideEffects,
	type Modifier,
	PointerSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	arrayMove,
	SortableContext,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ChevronDown, CircleX, GripVertical } from "lucide-react";
import {
	Suspense,
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { HNavBar, VStack } from "@/components/layout";
import {
	AddResourceGroupButton,
	ResourceGroupDragContext,
	ResourceGroupHeader,
	ResourceItemActions,
} from "@/components/ResourceOrganization";
import { ScrollableCardTable } from "@/components/ScrollableCardTable";
import { SearchBox } from "@/components/SearchBox";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter, DialogTitle } from "@/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import type { TauriUserRepository } from "@/lib/bindings";
import { commands } from "@/lib/bindings";
import { type DialogContext, openSingleDialog } from "@/lib/dialog";
import { tc, tt } from "@/lib/i18n";
import { usePrevPathName } from "@/lib/prev-page";
import {
	repositoryOrganizationKey,
	resourceItem,
	resourceSections,
	useResourceOrganization,
	type ResourceOrganization,
} from "@/lib/resource-organization";
import { toastThrownError } from "@/lib/toast";
import { useTauriListen } from "@/lib/use-tauri-listen";
import { cn } from "@/lib/utils";
import { HeadingPageName } from "../-tab-selector";
import { addRepository, openAddRepositoryDialog } from "./-use-add-repository";
import { importRepositories } from "./-use-import-repositories";

export const Route = createFileRoute("/_main/packages/repositories/")({
	component: Page,
});

type UserRepoWithListId = TauriUserRepository & { listId: string };

function Page() {
	return (
		<Suspense>
			<PageBody />
		</Suspense>
	);
}

const restrictToVerticalAxis: Modifier = ({ transform }) => ({
	...transform,
	x: 0,
});

const DRAG_OVERLAY_MODIFIERS = [restrictToVerticalAxis];

const customDropAnimation: typeof defaultDropAnimation = {
	...defaultDropAnimation,
	sideEffects: defaultDropAnimationSideEffects({
		styles: {
			active: { opacity: "0" },
		},
	}),
};

const TABLE_HEAD = [
	"", // checkbox
	"general:name",
	"vpm repositories:url",
	"", // actions
	"", // grip handle
] as const;

const environmentRepositoriesInfo = queryOptions({
	queryKey: ["environmentRepositoriesInfo"],
	queryFn: commands.environmentRepositoriesInfo,
});

// Scrolls the given viewport element when the pointer is near the top or bottom
// edge during drag. dnd-kit's built-in autoscroll is disabled because it causes
// jitter with Radix UI ScrollArea (wrong container detection + double-smoothing).
function useDragAutoScroll(
	viewportRef: React.RefObject<HTMLElement | null>,
	isActive: boolean,
): void {
	useEffect(() => {
		if (!isActive) return;

		const THRESHOLD = 80; // px from edge to begin scrolling
		const MAX_SPEED = 15; // px/frame at the very edge

		let pointerY = 0;
		const onPointerMove = (e: PointerEvent) => {
			pointerY = e.clientY;
		};
		window.addEventListener("pointermove", onPointerMove, { passive: true });

		let rafId: number;
		const tick = () => {
			const viewport = viewportRef.current;
			if (viewport) {
				const { top, bottom } = viewport.getBoundingClientRect();
				const distFromTop = pointerY - top;
				const distFromBottom = bottom - pointerY;

				let delta = 0;
				if (distFromTop >= 0 && distFromTop < THRESHOLD) {
					delta = -MAX_SPEED * (1 - distFromTop / THRESHOLD);
				} else if (distFromBottom >= 0 && distFromBottom < THRESHOLD) {
					delta = MAX_SPEED * (1 - distFromBottom / THRESHOLD);
				}

				if (delta !== 0) {
					viewport.scrollTo({
						top: viewport.scrollTop + delta,
						behavior: "instant",
					});
				}
			}
			rafId = requestAnimationFrame(tick);
		};
		rafId = requestAnimationFrame(tick);

		return () => {
			window.removeEventListener("pointermove", onPointerMove);
			cancelAnimationFrame(rafId);
		};
	}, [isActive, viewportRef]);
}

function computeSlotKey(repo: TauriUserRepository, used: Set<string>): string {
	const base = `${repo.id} ${repo.url ?? ""}`;
	let key = base;
	let counter = 0;
	while (used.has(key)) {
		counter++;
		key = `${base} ${counter}`;
	}
	used.add(key);
	return key;
}

function PageBody() {
	const result = useQuery(environmentRepositoriesInfo);
	const organization = useResourceOrganization("repositories");
	const [priorityMode, setPriorityMode] = useState(false);
	const [search, setSearch] = useState("");

	const exportRepositories = useMutation({
		mutationFn: async () => await commands.environmentExportRepositories(),
		onError: (e) => {
			console.error(e);
			toastThrownError(e);
		},
	});

	const importRepositoriesMutation = useMutation({
		mutationFn: async () => await importRepositories(),
		onError: (e) => {
			console.error(e);
			toastThrownError(e);
		},
	});

	const processDeepLink = useCallback(async function processDeepLink() {
		const data = await commands.deepLinkTakeAddRepository();
		if (data == null) return;
		await addRepository(data.url, data.headers);
	}, []);

	const hiddenUserRepos = useMemo(
		() => new Set(result.data?.hidden_user_repositories),
		[result.data?.hidden_user_repositories],
	);

	useTauriListen<null>("deep-link-add-repository", (_) => {
		void processDeepLink();
	});

	// biome-ignore lint/correctness/useExhaustiveDependencies: we want to do on mount
	useEffect(() => {
		void processDeepLink();
		// Only for initial load
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const guiAnimation = useQuery({
		queryKey: ["environmentGuiAnimation"],
		queryFn: commands.environmentGuiAnimation,
		initialData: true,
	}).data;

	const userRepos = result.data?.user_repositories;

	const listIdMapRef = useRef<Map<string, string>>(new Map());

	const augmentedUserRepos = useMemo<UserRepoWithListId[]>(() => {
		if (!userRepos) {
			listIdMapRef.current = new Map();
			return [];
		}
		const prev = listIdMapRef.current;
		const next = new Map<string, string>();
		const usedKeys = new Set<string>();
		const result: UserRepoWithListId[] = [];

		for (const r of userRepos) {
			const key = computeSlotKey(r, usedKeys);
			const listId = prev.get(key) ?? crypto.randomUUID();
			next.set(key, listId);
			result.push({ ...r, listId });
		}

		listIdMapRef.current = next;
		return result;
	}, [userRepos]);

	const [orderedListIds, setOrderedListIds] = useState<string[]>(() =>
		augmentedUserRepos.map((r) => r.listId),
	);

	useEffect(() => {
		setOrderedListIds(augmentedUserRepos.map((r) => r.listId));
	}, [augmentedUserRepos]);

	const userRepoByListId = useMemo(
		() => new Map(augmentedUserRepos.map((r) => [r.listId, r])),
		[augmentedUserRepos],
	);

	const userRepoByListIdRef =
		useRef<Map<string, UserRepoWithListId>>(userRepoByListId);
	useEffect(() => {
		userRepoByListIdRef.current = userRepoByListId;
	}, [userRepoByListId]);

	const [activeId, setActiveId] = useState<string | null>(null);
	const activeRepo = activeId ? userRepoByListId.get(activeId) : undefined;
	const [overId, setOverId] = useState<string | null>(null);
	const [columnWidths, setColumnWidths] = useState<number[]>([]);
	const theadRowRef = useRef<HTMLTableRowElement>(null);
	const scrollViewportRef = useRef<HTMLDivElement>(null);

	const sensors = useSensors(useSensor(PointerSensor));

	const orderedListIdsSet = useMemo(
		() => new Set(orderedListIds),
		[orderedListIds],
	);

	const collisionDetection = useCallback<CollisionDetection>(
		(args) =>
			closestCenter({
				...args,
				droppableContainers: args.droppableContainers.filter((c) =>
					orderedListIdsSet.has(c.id as string),
				),
			}),
		[orderedListIdsSet],
	);

	const queryClient = useQueryClient();
	const reorderMutation = useMutation({
		mutationFn: (listIds: string[]) => {
			const repos = listIds
				.map((lid) => userRepoByListId.get(lid))
				.filter((r): r is UserRepoWithListId => r !== undefined)
				.map((r) => ({ index: r.index, id: r.id }));
			return commands.environmentReorderRepositories(repos);
		},
		// Pin listIds to the new positions so duplicate-keyed rows don't swap their listIds on refetch.
		onMutate: (newListIds: string[]) => {
			const prevMap = new Map(listIdMapRef.current);
			const rebuilt = new Map<string, string>();
			const usedKeys = new Set<string>();
			for (const lid of newListIds) {
				const repo = userRepoByListIdRef.current.get(lid);
				if (!repo) continue;
				const key = computeSlotKey(repo, usedKeys);
				rebuilt.set(key, lid);
			}
			listIdMapRef.current = rebuilt;
			return { prevMap };
		},
		onSettled: () => queryClient.invalidateQueries(environmentRepositoriesInfo),
		onError: (e, _newListIds, ctx) => {
			if (ctx?.prevMap) listIdMapRef.current = ctx.prevMap;
			toastThrownError(e);
		},
	});

	const setHideRepository = useMutation({
		mutationFn: async ({ id, shown }: { id: string; shown: boolean }) => {
			if (shown) {
				await commands.environmentShowRepository(id);
			} else {
				await commands.environmentHideRepository(id);
			}
		},
		onMutate: async ({ id, shown }: { id: string; shown: boolean }) => {
			await queryClient.cancelQueries(environmentRepositoriesInfo);
			const data = queryClient.getQueryData(
				environmentRepositoriesInfo.queryKey,
			);
			if (data !== undefined) {
				const hidden_user_repositories = shown
					? data.hidden_user_repositories.filter((item) => item !== id)
					: [...new Set([...data.hidden_user_repositories, id])];

				queryClient.setQueryData(environmentRepositoriesInfo.queryKey, {
					...data,
					hidden_user_repositories,
				});
			}
			return data;
		},
		onError: (e, _, ctx) => {
			reportError(e);
			console.error(e);
			queryClient.setQueryData(environmentRepositoriesInfo.queryKey, ctx);
		},
		onSettled: async () => {
			await queryClient.invalidateQueries(environmentRepositoriesInfo);
		},
	});

	const activeVisualIndex = useMemo(() => {
		if (!activeId) return 0;
		const effectiveId = overId ?? activeId;
		return orderedListIds.indexOf(effectiveId) + 2; // +2 for the 2 fixed rows
	}, [activeId, overId, orderedListIds]);

	function handleDragStart(event: DragStartEvent) {
		setActiveId(event.active.id as string);
		if (theadRowRef.current) {
			const widths = Array.from(
				theadRowRef.current.querySelectorAll("th"),
				(th) => th.getBoundingClientRect().width,
			);
			setColumnWidths(widths);
		}
	}

	function handleDragOver(event: DragOverEvent) {
		setOverId((event.over?.id as string | null) ?? null);
	}

	function handleDragEnd(event: DragEndEvent) {
		setActiveId(null);
		setOverId(null);
		const { active, over } = event;
		if (over && active.id !== over.id) {
			const oldIndex = orderedListIds.indexOf(active.id as string);
			const newIndex = orderedListIds.indexOf(over.id as string);
			const newListIds = arrayMove(orderedListIds, oldIndex, newIndex);
			setOrderedListIds(newListIds);
			reorderMutation.mutate(newListIds);
		}
	}

	function handleDragCancel() {
		setActiveId(null);
		setOverId(null);
	}

	useDragAutoScroll(scrollViewportRef, activeId !== null);

	const bodyAnimation = usePrevPathName().startsWith("/packages")
		? "slide-right"
		: "";

	return (
		<DndContext
			sensors={sensors}
			collisionDetection={collisionDetection}
			autoScroll={false}
			onDragStart={handleDragStart}
			onDragOver={handleDragOver}
			onDragEnd={handleDragEnd}
			onDragCancel={handleDragCancel}
		>
			<VStack>
				<div style={activeId !== null ? { pointerEvents: "none" } : undefined}>
					<HNavBar
						className="shrink-0"
						leading={
							<>
								<HeadingPageName pageType={"/packages/repositories"} />
								{!priorityMode && (
									<>
										<SearchBox
											className="min-w-36 flex-1"
											value={search}
											onChange={(event) => setSearch(event.target.value)}
										/>
										<AddResourceGroupButton organization={organization} />
									</>
								)}
								<Button
									variant="ghost"
									type="button"
									onClick={() => setPriorityMode(!priorityMode)}
								>
									{priorityMode ? "返回分类" : "排列仓库优先级"}
								</Button>
							</>
						}
						trailing={
							<DropdownMenu>
								<div className={"flex divide-x"}>
									<Button
										className={"rounded-r-none compact:h-10"}
										onClick={() => openAddRepositoryDialog()}
									>
										{tc("vpm repositories:button:add repository")}
									</Button>
									<DropdownMenuTrigger
										asChild
										className={"rounded-l-none pl-2 pr-2 compact:h-10"}
									>
										<Button>
											<ChevronDown className={"w-4 h-4"} />
										</Button>
									</DropdownMenuTrigger>
								</div>
								<DropdownMenuContent>
									<DropdownMenuItem
										onClick={() => importRepositoriesMutation.mutate()}
									>
										{tc("vpm repositories:button:import repositories")}
									</DropdownMenuItem>
									<DropdownMenuItem onClick={() => exportRepositories.mutate()}>
										{tc("vpm repositories:button:export repositories")}
									</DropdownMenuItem>
								</DropdownMenuContent>
							</DropdownMenu>
						}
					/>
				</div>
				<main
					className={`shrink overflow-hidden flex w-full h-full ${bodyAnimation}`}
				>
					<RepositoryTable
						scrollViewportRef={scrollViewportRef}
						orderedListIds={orderedListIds}
						userRepoByListId={userRepoByListId}
						hiddenUserRepos={hiddenUserRepos}
						theadRowRef={theadRowRef}
						guiAnimation={guiAnimation}
						onToggleVisibility={(id, shown) =>
							setHideRepository.mutate({ id, shown })
						}
						isDragActive={activeId !== null}
						organization={organization}
						priorityMode={priorityMode}
						search={search}
					/>
				</main>
			</VStack>
			<DragOverlay
				modifiers={DRAG_OVERLAY_MODIFIERS}
				dropAnimation={guiAnimation ? customDropAnimation : null}
			>
				{activeId ? (
					<RepositoryDragOverlay
						repo={activeRepo}
						note={
							activeRepo
								? resourceItem(
										organization.data,
										repositoryOrganizationKey(activeRepo.id, activeRepo.url),
									).note
								: undefined
						}
						selected={
							!hiddenUserRepos.has(userRepoByListId.get(activeId)?.id ?? "")
						}
						columnWidths={columnWidths}
						visualIndex={activeVisualIndex}
						guiAnimation={guiAnimation}
					/>
				) : null}
			</DragOverlay>
		</DndContext>
	);
}

type RepositoryEntry = {
	rowKey: string;
	listId?: string;
	id: string;
	index?: number;
	displayName: string;
	url: string | null;
};

function RepositoryTable({
	scrollViewportRef,
	orderedListIds,
	userRepoByListId,
	hiddenUserRepos,
	theadRowRef,
	guiAnimation,
	onToggleVisibility,
	isDragActive,
	organization,
	priorityMode,
	search,
}: {
	scrollViewportRef: React.RefObject<HTMLDivElement | null>;
	orderedListIds: string[];
	userRepoByListId: Map<string, UserRepoWithListId>;
	hiddenUserRepos: Set<string>;
	theadRowRef: React.RefObject<HTMLTableRowElement | null>;
	guiAnimation: boolean;
	onToggleVisibility: (id: string, shown: boolean) => void;
	isDragActive: boolean;
	organization: ResourceOrganization;
	priorityMode: boolean;
	search: string;
}) {
	const rows: RepositoryEntry[] = [
		{
			rowKey: "official",
			id: "com.vrchat.repos.official",
			url: "https://packages.vrchat.com/official?download",
			displayName: tt("vpm repositories:source:official"),
		},
		{
			rowKey: "curated",
			id: "com.vrchat.repos.curated",
			url: "https://packages.vrchat.com/curated?download",
			displayName: tt("vpm repositories:source:curated"),
		},
	];
	for (const listId of orderedListIds) {
		const repo = userRepoByListId.get(listId);
		if (repo)
			rows.push({
				rowKey: listId,
				listId,
				id: repo.id,
				index: repo.index,
				displayName: repo.display_name,
				url: repo.url,
			});
	}
	const keyFor = (repo: RepositoryEntry) =>
		repositoryOrganizationKey(repo.id, repo.url);
	const categoryChoices = rows.map((repo) => ({
		key: keyFor(repo),
		name: repo.displayName,
		detail: repo.url || repo.id,
	}));
	const keyword = search.trim().toLowerCase();
	const sections = resourceSections(
		organization.data,
		keyword
			? rows.filter((repo) =>
					[
						repo.displayName,
						repo.url,
						resourceItem(organization.data, keyFor(repo)).note,
					].some((value) => value?.toLowerCase().includes(keyword)),
				)
			: rows,
		keyFor,
		Boolean(keyword),
	);

	const renderRow = (
		repo: RepositoryEntry,
		index: number,
		sectionId?: string,
	) => {
		const rowKey = sectionId ? [sectionId, repo.rowKey].join(":") : repo.rowKey;
		return (
			<RepositoryRow
				key={rowKey}
				listId={repo.listId}
				rowKey={rowKey}
				repoId={repo.id}
				repoIndex={repo.index}
				displayName={repo.displayName}
				url={repo.url}
				hiddenUserRepos={hiddenUserRepos}
				canRemove={repo.listId !== undefined}
				rowIndex={index}
				guiAnimation={guiAnimation}
				onToggleVisibility={onToggleVisibility}
				isDragActive={isDragActive}
				reorderEnabled={priorityMode}
				note={resourceItem(organization.data, keyFor(repo)).note}
				organizationActions={
					!priorityMode &&
					organization.ready && (
						<ResourceItemActions
							organization={organization}
							itemKey={keyFor(repo)}
							itemName={repo.displayName}
						/>
					)
				}
			/>
		);
	};

	const table = (
		<ScrollableCardTable
			className="h-full w-full"
			viewportRef={scrollViewportRef}
		>
			<thead>
				<tr ref={theadRowRef}>
					{TABLE_HEAD.map((head, index) => (
						<th
							// biome-ignore lint/suspicious/noArrayIndexKey: static array
							key={index}
							className="sticky top-0 z-10 border-b border-primary bg-secondary text-secondary-foreground px-2.5 py-1.5"
						>
							<small className="font-normal leading-none">{tc(head)}</small>
						</th>
					))}
				</tr>
			</thead>
			{priorityMode ? (
				<tbody>
					<SortableContext
						items={orderedListIds}
						strategy={verticalListSortingStrategy}
					>
						{rows.map((repo, index) => renderRow(repo, index))}
					</SortableContext>
				</tbody>
			) : (
				sections.map((section) => (
					<tbody key={section.id}>
						<tr>
							<td colSpan={TABLE_HEAD.length}>
								<ResourceGroupHeader
									organization={organization}
									section={section}
									choices={categoryChoices}
									searching={Boolean(keyword)}
								/>
							</td>
						</tr>
						{!section.collapsed &&
							section.items.map((repo, index) =>
								renderRow(repo, index, section.id),
							)}
					</tbody>
				))
			)}
		</ScrollableCardTable>
	);
	return priorityMode ? (
		table
	) : (
		<ResourceGroupDragContext
			organization={organization}
			sectionIds={sections.map((section) => section.id)}
			disabled={Boolean(keyword) || !organization.ready}
		>
			{table}
		</ResourceGroupDragContext>
	);
}

const CELL_CLASS = "p-2.5 compact:py-1 align-middle";

function RepositoryRowCells({
	labelId,
	displayName,
	url,
	canRemove,
	selected,
	onCheckedChange,
	onRemove,
	note,
	organizationActions,
	reorderEnabled,
	dragListeners,
	dragAttributes,
}: {
	labelId?: string;
	displayName: string;
	url: string | null | undefined;
	canRemove: boolean;
	selected: boolean;
	onCheckedChange?: (shown: boolean) => void;
	onRemove?: () => void;
	note?: string;
	organizationActions?: React.ReactNode;
	reorderEnabled: boolean;
	dragListeners?: ReturnType<typeof useSortable>["listeners"];
	dragAttributes?: ReturnType<typeof useSortable>["attributes"];
}) {
	const interactive = onCheckedChange !== undefined;
	return (
		<>
			<td className={CELL_CLASS}>
				{interactive ? (
					<div className="flex">
						<Checkbox
							id={labelId}
							checked={selected}
							onCheckedChange={(x) => onCheckedChange(x === true)}
						/>
					</div>
				) : (
					<div className="pointer-events-none flex">
						<Checkbox checked={selected} />
					</div>
				)}
			</td>
			<td className={CELL_CLASS}>
				{interactive ? (
					<label htmlFor={labelId}>
						<p className="font-normal">{displayName}</p>
					</label>
				) : (
					<p className="font-normal">{displayName}</p>
				)}
				{note && (
					<p className="mt-0.5 max-w-72 break-words text-xs text-muted-foreground">
						{note}
					</p>
				)}
			</td>
			<td className={CELL_CLASS}>
				<p className="font-normal">{url}</p>
			</td>
			<td className={`${CELL_CLASS} w-0`}>
				<div className="flex items-center gap-1">
					{organizationActions}
					{interactive ? (
						<Tooltip>
							<TooltipTrigger asChild={canRemove}>
								<Button
									disabled={!canRemove}
									onClick={onRemove}
									variant={"ghost"}
									size={"icon"}
								>
									<CircleX className={"size-5 text-destructive"} />
								</Button>
							</TooltipTrigger>
							<TooltipContent>
								{canRemove
									? tc("vpm repositories:remove repository")
									: tc(
											"vpm repositories:tooltip:remove curated or official repository",
										)}
							</TooltipContent>
						</Tooltip>
					) : (
						<Button variant={"ghost"} size={"icon"} disabled>
							<CircleX className={"size-5 text-destructive"} />
						</Button>
					)}
				</div>
			</td>
			<td
				className={cn(
					CELL_CLASS,
					"w-0",
					reorderEnabled && (canRemove ? "cursor-move" : "cursor-not-allowed"),
				)}
				{...(canRemove ? dragListeners : undefined)}
				{...(canRemove ? dragAttributes : undefined)}
			>
				{reorderEnabled && (
					<GripVertical
						className={cn(
							"size-5 text-muted-foreground",
							!canRemove && "opacity-50",
						)}
					/>
				)}
			</td>
		</>
	);
}

function RepositoryRow({
	listId,
	rowKey,
	repoId,
	repoIndex,
	displayName,
	url,
	hiddenUserRepos,
	canRemove,
	rowIndex,
	guiAnimation,
	onToggleVisibility,
	isDragActive,
	reorderEnabled,
	note,
	organizationActions,
}: {
	listId?: string;
	rowKey: string;
	repoId: TauriUserRepository["id"];
	repoIndex?: number;
	displayName: TauriUserRepository["display_name"];
	url: TauriUserRepository["url"];
	hiddenUserRepos: Set<string>;
	canRemove: boolean;
	rowIndex: number;
	guiAnimation: boolean;
	onToggleVisibility: (id: string, shown: boolean) => void;
	isDragActive: boolean;
	reorderEnabled: boolean;
	note: string;
	organizationActions?: React.ReactNode;
}) {
	const labelId = useId();

	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({
		id: reorderEnabled && listId ? listId : rowKey,
		disabled: {
			draggable: !reorderEnabled || !canRemove,
			droppable: !reorderEnabled || !canRemove,
		},
	});

	const visualIndex = useMemo(() => {
		if (isDragging) return rowIndex;
		const dy = transform?.y ?? 0;
		if (dy < 0) return rowIndex - 1;
		if (dy > 0) return rowIndex + 1;
		return rowIndex;
	}, [rowIndex, transform?.y, isDragging]);

	const dragStyle = useMemo<React.CSSProperties>(
		() => ({
			transform: transform ? `translateY(${transform.y}px)` : undefined,
			transition: guiAnimation
				? [transition, isDragActive ? undefined : "background-color 200ms ease"]
						.filter(Boolean)
						.join(", ") || undefined
				: undefined,
			opacity: isDragging ? 0 : 1,
			position: "relative",
		}),
		[transform, transition, isDragging, guiAnimation, isDragActive],
	);

	const selected = !hiddenUserRepos.has(repoId);

	return (
		<tr
			ref={setNodeRef}
			style={dragStyle}
			className={visualIndex % 2 === 1 ? "bg-secondary/30" : ""}
		>
			<RepositoryRowCells
				labelId={labelId}
				displayName={displayName}
				url={url}
				canRemove={canRemove}
				selected={selected}
				onCheckedChange={(shown) => onToggleVisibility(repoId, shown)}
				onRemove={() =>
					void openSingleDialog(RemoveRepositoryDialog, {
						displayName,
						index: repoIndex ?? 0,
						id: repoId,
					})
				}
				note={note}
				organizationActions={organizationActions}
				reorderEnabled={reorderEnabled}
				dragListeners={reorderEnabled ? listeners : undefined}
				dragAttributes={reorderEnabled ? attributes : undefined}
			/>
		</tr>
	);
}

function RepositoryDragOverlay({
	repo,
	note,
	selected,
	columnWidths,
	visualIndex,
	guiAnimation,
}: {
	repo: TauriUserRepository | undefined;
	note?: string;
	selected: boolean;
	columnWidths: number[];
	visualIndex: number;
	guiAnimation: boolean;
}) {
	const style = useMemo<React.CSSProperties>(
		() => ({
			transition: guiAnimation ? "background-color 200ms ease" : undefined,
		}),
		[guiAnimation],
	);

	if (!repo) return null;
	return (
		<table
			className={cn(
				"w-full table-fixed text-left",
				visualIndex % 2 === 1 ? "bg-secondary/30" : "",
			)}
			style={style}
		>
			{columnWidths.length > 0 && (
				<colgroup>
					{columnWidths.map((w, i) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: fixed column order
						<col key={i} style={{ width: w }} />
					))}
				</colgroup>
			)}
			<tbody>
				<tr>
					<RepositoryRowCells
						displayName={repo.display_name}
						url={repo.url}
						note={note}
						canRemove={true}
						reorderEnabled
						selected={selected}
					/>
				</tr>
			</tbody>
		</table>
	);
}

function RemoveRepositoryDialog({
	dialog,
	displayName,
	index,
	id,
}: {
	dialog: DialogContext<void>;
	displayName: string;
	index: number;
	id: string;
}) {
	const queryClient = useQueryClient();

	const removeRepository = useMutation({
		mutationFn: async (args: { index: number; id: string }) =>
			await commands.environmentRemoveRepository(args.index, args.id),
		onMutate: async ({ index }) => {
			await queryClient.cancelQueries(environmentRepositoriesInfo);
			const data = queryClient.getQueryData(
				environmentRepositoriesInfo.queryKey,
			);
			if (data !== undefined) {
				queryClient.setQueryData(environmentRepositoriesInfo.queryKey, {
					...data,
					user_repositories: data.user_repositories.filter(
						(x) => x.index !== index,
					),
				});
			}
			return data;
		},
		onError: (e, _args, ctx) => {
			queryClient.setQueryData(environmentRepositoriesInfo.queryKey, ctx);
			toastThrownError(e);
		},
		onSettled: () => queryClient.invalidateQueries(environmentRepositoriesInfo),
	});

	return (
		<>
			<DialogTitle>{tc("vpm repositories:remove repository")}</DialogTitle>
			<div>
				<p className={"whitespace-normal font-normal"}>
					{tc("vpm repositories:dialog:confirm remove description", {
						name: displayName,
					})}
				</p>
			</div>
			<DialogFooter>
				<Button onClick={() => dialog.close()}>
					{tc("general:button:cancel")}
				</Button>
				<Button
					onClick={() => {
						dialog.close();
						removeRepository.mutate({ index, id });
					}}
					className={"ml-2"}
				>
					{tc("vpm repositories:remove repository")}
				</Button>
			</DialogFooter>
		</>
	);
}
