import {
	closestCenter,
	DndContext,
	type DragEndEvent,
	KeyboardSensor,
	PointerSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	arrayMove,
	SortableContext,
	sortableKeyboardCoordinates,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Ellipsis, FolderPlus } from "lucide-react";
import {
	createContext,
	type ReactNode,
	useContext,
	useMemo,
	useRef,
	useState,
} from "react";
import Loading from "@/app/-loading";
import { Button } from "@/components/ui/button";
import {
	DialogDescription,
	DialogFooter,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
	commands,
	type ProjectOrganization as Organization,
	type ProjectOrganizationEdit as ProjectEdit,
	type TauriProject,
} from "@/lib/bindings";
import { type DialogContext, openSingleDialog } from "@/lib/dialog";
import { toastThrownError } from "@/lib/toast";

type Group = Organization["projectGroups"][number];
type SearchRange = "全部" | "工程名" | "备注" | "标签";
type Section = Group & { projects: TauriProject[]; system: boolean };

const favoriteId = "__favorites__";
const ungroupedId = "__ungrouped__";
const organizationKey = ["projectOrganization"];
const projectsKey = ["environmentProjects"];

const OrganizationContext = createContext<{
	state: Organization;
	search: string;
	range: SearchRange;
	setRange: (range: SearchRange) => void;
	update: (apply: (state: Organization) => Organization) => Promise<void>;
	editProjects: (edits: ProjectEdit[]) => Promise<void>;
	projects: TauriProject[];
} | null>(null);
let sessionRange: SearchRange = "全部";

export function OrganizationProvider({
	children,
	search,
	projects,
}: {
	children: ReactNode;
	search: string;
	projects: TauriProject[];
}) {
	const queryClient = useQueryClient();
	const query = useQuery({
		queryKey: organizationKey,
		queryFn: () => commands.environmentProjectOrganization(),
	});
	const [range, setRange] = useState(sessionRange);
	const queue = useRef(Promise.resolve());
	const editProjects = async (edits: ProjectEdit[]) => {
		await commands.environmentEditProjectOrganization(edits);
		await queryClient.invalidateQueries({ queryKey: projectsKey });
	};

	const update = (apply: (state: Organization) => Organization) => {
		const request = queue.current.then(async () => {
			const previous =
				queryClient.getQueryData<Organization>(organizationKey) ??
				(await queryClient.fetchQuery<Organization>({
					queryKey: organizationKey,
					queryFn: () => commands.environmentProjectOrganization(),
				}));
			const organization = normalizeOrder(apply(previous));
			await commands.environmentSetProjectOrganization(organization);
			queryClient.setQueryData(organizationKey, organization);
		});
		queue.current = request.catch(() => {});
		return request;
	};
	if (query.isPending) {
		return <Loading loadingText="正在读取项目设置…" />;
	}
	if (query.isError && !query.data) {
		return <p role="alert">读取项目设置失败。{String(query.error)}</p>;
	}
	return (
		<OrganizationContext.Provider
			value={{
				state: query.data,
				search: search.trim().toLocaleLowerCase(),
				range,
				setRange: (value) => {
					sessionRange = value;
					setRange(value);
				},
				update,
				editProjects,
				projects: projects,
			}}
		>
			{children}
		</OrganizationContext.Provider>
	);
}

function useOrganization() {
	const context = useContext(OrganizationContext);
	if (!context) throw new Error("Project organization is unavailable");
	return context;
}

function normalizeOrder(state: Organization): Organization {
	const fallback = [
		favoriteId,
		...[...state.projectGroups]
			.sort((a, b) => a.order - b.order)
			.map((group) => group.id),
		ungroupedId,
	];
	const validIds = new Set(fallback);
	const order = [
		...new Set([
			...state.projectGroupOrder.filter((id) => validIds.has(id)),
			...fallback,
		]),
	];
	return { ...state, projectGroupOrder: order };
}

export function useProjectSections(projects: TauriProject[]) {
	const { state, search, range } = useOrganization();
	return useMemo(
		() => projectSections(projects, state, search, range),
		[projects, state, search, range],
	);
}

function projectSections(
	projects: TauriProject[],
	state: Organization,
	search: string,
	range: SearchRange,
) {
	const config = normalizeOrder(state);
	const customGroups = new Map(
		config.projectGroups.map((group) => [group.id, group]),
	);
	const sectionsById = new Map<string, Section>([
		[
			favoriteId,
			{
				id: favoriteId,
				name: "星标收藏",
				collapsed: config.favoritesCollapsed,
				order: 0,
				projects: [],
				system: true,
			},
		],
		[
			ungroupedId,
			{
				id: ungroupedId,
				name: "未分组",
				collapsed: config.ungroupedCollapsed,
				order: 0,
				projects: [],
				system: true,
			},
		],
		...config.projectGroups.map<[string, Section]>((group) => [
			group.id,
			{ ...group, projects: [], system: false },
		]),
	]);
	for (const project of projects) {
		const fields =
			range === "工程名"
				? [project.name]
				: range === "备注"
					? [project.note]
					: range === "标签"
						? project.tags
						: [project.name, project.note, ...project.tags];
		if (
			search &&
			!fields.some((value) => value?.toLocaleLowerCase().includes(search))
		)
			continue;
		const memberships = project.groups.filter((id) => customGroups.has(id));
		if (project.favorite) sectionsById.get(favoriteId)?.projects.push(project);
		if (!memberships.length)
			sectionsById.get(ungroupedId)?.projects.push(project);
		for (const id of new Set(memberships))
			sectionsById.get(id)?.projects.push(project);
	}
	return config.projectGroupOrder.flatMap((id) => {
		const section = sectionsById.get(id);
		return section && (section.projects.length || (!search && !section.system))
			? [{ ...section, collapsed: !search && section.collapsed }]
			: [];
	});
}

export function ProjectSectionList({
	sections,
	children,
}: {
	sections: Section[];
	children: ReactNode;
}) {
	const { search, update } = useOrganization();
	const sensors = useSensors(
		useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);
	const move = ({ active, over }: DragEndEvent) => {
		if (search || !over || active.id === over.id) return;
		void update((state) => {
			const order = normalizeOrder(state).projectGroupOrder;
			const from = order.indexOf(String(active.id));
			const to = order.indexOf(String(over.id));
			return from < 0 || to < 0
				? state
				: { ...state, projectGroupOrder: arrayMove(order, from, to) };
		}).catch(toastThrownError);
	};
	return (
		<DndContext
			sensors={sensors}
			collisionDetection={closestCenter}
			onDragEnd={move}
		>
			<SortableContext
				items={sections.map((section) => section.id)}
				strategy={verticalListSortingStrategy}
			>
				{children}
			</SortableContext>
		</DndContext>
	);
}

export function ProjectSectionHeader({ section }: { section: Section }) {
	const { state, search, projects, update, editProjects } = useOrganization();
	const {
		attributes,
		listeners,
		setNodeRef,
		setActivatorNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({ id: section.id, disabled: Boolean(search) });
	const members = projects.filter((project) =>
		project.groups.includes(section.id),
	);
	const toggle = () =>
		update((config) => {
			if (section.id === favoriteId)
				return { ...config, favoritesCollapsed: !config.favoritesCollapsed };
			if (section.id === ungroupedId)
				return { ...config, ungroupedCollapsed: !config.ungroupedCollapsed };
			return {
				...config,
				projectGroups: config.projectGroups.map((group) =>
					group.id === section.id
						? { ...group, collapsed: !group.collapsed }
						: group,
				),
			};
		});
	const reorder = (first: boolean) =>
		update((config) => {
			const rest = normalizeOrder(config).projectGroupOrder.filter(
				(id) => id !== section.id,
			);
			return {
				...config,
				projectGroupOrder: first
					? [section.id, ...rest]
					: [...rest, section.id],
			};
		});
	const rename = async () => {
		const name = await openSingleDialog(GroupNameDialog, {
			title: "重命名",
			name: section.name,
		});
		if (name)
			await update((config) => ({
				...config,
				projectGroups: config.projectGroups.map((group) =>
					group.id === section.id ? { ...group, name } : group,
				),
			}));
	};
	const add = async () => {
		const ids = new Set(state.projectGroups.map((group) => group.id));
		const candidates = projects.filter(
			(project) => !project.groups.some((id) => ids.has(id)),
		);
		const paths = await openSingleDialog(ProjectPicker, {
			projects: candidates,
		});
		if (paths?.length)
			await editProjects(paths.map((path) => ({ path, groups: [section.id] })));
	};
	const remove = async (deleteGroup: boolean) => {
		const title = deleteGroup
			? "确定删除「" + section.name + "」分组？"
			: "确定将「" +
				section.name +
				"」内的全部 " +
				members.length +
				" 个工程移出？";
		const confirmed = await openSingleDialog(OrganizationConfirm, {
			title,
			message: "工程文件及其他分组归属会保留。",
			action: deleteGroup ? "删除分组" : "移出",
		});
		if (!confirmed) return;
		if (members.length)
			await editProjects(
				members.map((project) => ({
					path: project.path,
					groups: project.groups.filter((id) => id !== section.id),
				})),
			);
		if (deleteGroup)
			await update((config) => ({
				...config,
				projectGroups: config.projectGroups.filter(
					(group) => group.id !== section.id,
				),
			}));
	};
	const menu = (action: () => Promise<void>) => () => {
		void action().catch(toastThrownError);
	};
	return (
		<div
			ref={setNodeRef}
			className="relative flex min-h-8 items-stretch bg-background"
			style={{
				transform: CSS.Translate.toString(transform),
				transition,
				zIndex: isDragging ? 20 : undefined,
			}}
		>
			<Button
				className="size-7 self-center"
				variant="ghost"
				size="icon"
				aria-label={section.collapsed ? "展开分组" : "折叠分组"}
				aria-expanded={!section.collapsed}
				disabled={Boolean(search)}
				onClick={menu(toggle)}
			>
				{section.collapsed ? (
					<ChevronRight className="size-4" />
				) : (
					<ChevronDown className="size-4" />
				)}
			</Button>
			<div
				ref={setActivatorNodeRef}
				{...attributes}
				{...listeners}
				className={
					"flex min-w-0 flex-1 items-center justify-between gap-3 px-1 select-none " +
					(search ? "" : "cursor-grab touch-none active:cursor-grabbing")
				}
			>
				<span className="truncate">{section.name}</span>
				<span className="text-sm text-muted-foreground">
					{section.projects.length}
				</span>
			</div>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						className="size-7 self-center"
						variant="ghost"
						size="icon"
						aria-label={section.name + "的操作"}
					>
						<Ellipsis className="size-4" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">
					<DropdownMenuItem
						disabled={Boolean(search)}
						onSelect={menu(() => reorder(true))}
					>
						置顶
					</DropdownMenuItem>
					<DropdownMenuItem
						disabled={Boolean(search)}
						onSelect={menu(() => reorder(false))}
					>
						置底
					</DropdownMenuItem>
					{!section.system && (
						<>
							<DropdownMenuSeparator />
							<DropdownMenuItem onSelect={menu(add)}>添加工程</DropdownMenuItem>
							<DropdownMenuItem
								disabled={!members.length}
								onSelect={menu(() => remove(false))}
							>
								移出所有工程
							</DropdownMenuItem>
							<DropdownMenuSeparator />
							<DropdownMenuItem onSelect={menu(rename)}>
								重命名
							</DropdownMenuItem>
							<DropdownMenuSeparator />
							<DropdownMenuItem
								className="text-destructive"
								onSelect={menu(() => remove(true))}
							>
								删除分组
							</DropdownMenuItem>
						</>
					)}
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
}

export function ProjectSearchOptions({ area }: { area: "range" | "options" }) {
	const { range, setRange, state, update } = useOrganization();
	const create = async () => {
		const name = await openSingleDialog(GroupNameDialog, {
			title: "新建分组",
			name: "",
		});
		if (!name) return;
		const id = crypto.randomUUID();
		await update((config) => ({
			...config,
			projectGroups: [
				...config.projectGroups,
				{ id, name, collapsed: false, order: 0 },
			],
			projectGroupOrder: [id, ...normalizeOrder(config).projectGroupOrder],
		}));
	};
	return area === "range" ? (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button variant="ghost" aria-label="搜索范围">
					{range}
					<ChevronDown className="size-4" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start">
				{(["全部", "工程名", "备注", "标签"] as const).map((option) => (
					<DropdownMenuItem key={option} onSelect={() => setRange(option)}>
						{option === range ? "● " : ""}
						{option}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	) : (
		<>
			{(["hideProjectName", "hideProjectPath"] as const).map((key) => {
				const label = key === "hideProjectName" ? "隐藏工程名" : "隐藏工程路径";
				return (
					<button
						type="button"
						role="switch"
						key={key}
						aria-label={label}
						aria-checked={state[key]}
						title={label}
						className={
							"relative h-5 w-9 shrink-0 rounded-full " +
							(state[key] ? "bg-primary" : "bg-muted")
						}
						onClick={() =>
							void update((previous) => ({
								...previous,
								[key]: !previous[key],
							})).catch(toastThrownError)
						}
					>
						<span
							className={
								"absolute top-0.5 left-0.5 size-4 rounded-full bg-background transition-transform " +
								(state[key] ? "translate-x-4" : "")
							}
						/>
					</button>
				);
			})}
			<Button
				variant="ghost"
				size="icon"
				aria-label="新建分组"
				title="新建分组"
				onClick={() => void create().catch(toastThrownError)}
			>
				<FolderPlus className="size-5" />
			</Button>
		</>
	);
}

export function ProjectDetailsText({ project }: { project: TauriProject }) {
	const { state } = useOrganization();
	const name = state.hideProjectName ? project.note : project.name;
	const note = state.hideProjectName ? null : project.note;
	return (
		<>
			{name && <p className="truncate font-normal">{name}</p>}
			{(note || project.tags.length > 0) && (
				<div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
					{note && <span>{note}</span>}
					{project.tags.map((tag) => (
						<span key={tag} className="rounded border px-1">
							{tag}
						</span>
					))}
				</div>
			)}
			{!state.hideProjectPath && (
				<p className="truncate text-sm opacity-50 compact:hidden">
					{project.path}
				</p>
			)}
		</>
	);
}
export function useHideProjectPath() {
	return useOrganization().state.hideProjectPath;
}

export function ProjectOrganizationMenu({
	project,
}: {
	project: TauriProject;
}) {
	const { state, editProjects } = useOrganization();
	const edit = async () => {
		const result = await openSingleDialog(ProjectEditDialog, {
			project,
			groups: state.projectGroups,
		});
		if (!result) return;
		if (
			project.groups.length &&
			!result.groups.length &&
			!(await confirmClear())
		)
			return;
		await editProjects([result]);
	};
	const confirmClear = () =>
		openSingleDialog(OrganizationConfirm, {
			title: "确定移出所有分组？",
			message: "工程将进入「未分组」，工程文件会保留。",
			action: "移出",
		});
	const clear = async () => {
		if (await confirmClear())
			await editProjects([{ path: project.path, groups: [] }]);
	};
	return (
		<>
			<DropdownMenuSeparator />
			<DropdownMenuItem onSelect={() => void edit().catch(toastThrownError)}>
				编辑标签和分组
			</DropdownMenuItem>
			<DropdownMenuSub>
				<DropdownMenuSubTrigger disabled={!state.projectGroups.length}>
					移动到分组
				</DropdownMenuSubTrigger>
				<DropdownMenuSubContent>
					{state.projectGroups.map((group) => (
						<DropdownMenuItem
							key={group.id}
							onSelect={() =>
								void editProjects([
									{ path: project.path, groups: [group.id] },
								]).catch(toastThrownError)
							}
						>
							{project.groups.includes(group.id) ? "✓ " : ""}
							{group.name}
						</DropdownMenuItem>
					))}
				</DropdownMenuSubContent>
			</DropdownMenuSub>
			<DropdownMenuItem
				disabled={!project.groups.length}
				onSelect={() => void clear().catch(toastThrownError)}
			>
				移出所有分组
			</DropdownMenuItem>
			<DropdownMenuSeparator />
		</>
	);
}

function OrganizationConfirm({
	title,
	message,
	action,
	dialog,
}: {
	title: string;
	message: string;
	action: string;
	dialog: DialogContext<boolean>;
}) {
	return (
		<>
			<DialogTitle>{title}</DialogTitle>
			<DialogDescription>{message}</DialogDescription>
			<DialogFooter>
				<Button variant="secondary" onClick={() => dialog.close(false)}>
					取消
				</Button>
				<Button variant="destructive" onClick={() => dialog.close(true)}>
					{action}
				</Button>
			</DialogFooter>
		</>
	);
}

function GroupNameDialog({
	title,
	name,
	dialog,
}: {
	title: string;
	name: string;
	dialog: DialogContext<string | null>;
}) {
	const [value, setValue] = useState(name);
	return (
		<form
			className="grid gap-4"
			onSubmit={(event) => {
				event.preventDefault();
				if (value.trim()) dialog.close(value.trim());
			}}
		>
			<DialogTitle>{title}</DialogTitle>
			<Input
				aria-label="分组名称"
				autoFocus
				value={value}
				onChange={(event) => setValue(event.target.value)}
			/>
			<DialogFooter>
				<Button
					type="button"
					variant="secondary"
					onClick={() => dialog.close(null)}
				>
					取消
				</Button>
				<Button disabled={!value.trim()}>保存</Button>
			</DialogFooter>
		</form>
	);
}

function ProjectEditDialog({
	project,
	groups,
	dialog,
}: {
	project: TauriProject;
	groups: Group[];
	dialog: DialogContext<ProjectEdit | null>;
}) {
	const [note, setNote] = useState(project.note ?? "");
	const [tags, setTags] = useState(project.tags.join(", "));
	const [selected, setSelected] = useState(project.groups);
	return (
		<>
			<DialogTitle>编辑「{project.name}」的备注、标签与分组</DialogTitle>
			<label className="grid gap-1">
				备注（仅 ALCOM 显示，不影响原工程）
				<Input value={note} onChange={(event) => setNote(event.target.value)} />
			</label>
			<label className="grid gap-1">
				标签（用逗号分隔）
				<Input value={tags} onChange={(event) => setTags(event.target.value)} />
			</label>
			<div className="grid gap-2">
				<div>所属分组</div>
				<div className="flex flex-wrap gap-2">
					{groups.map((group) => (
						<Button
							key={group.id}
							size="sm"
							variant={selected.includes(group.id) ? "default" : "secondary"}
							aria-pressed={selected.includes(group.id)}
							onClick={() =>
								setSelected((ids) =>
									ids.includes(group.id)
										? ids.filter((id) => id !== group.id)
										: [...ids, group.id],
								)
							}
						>
							{selected.includes(group.id) ? "✓ " : ""}
							{group.name}
						</Button>
					))}
				</div>
				{selected.length > 0 && (
					<Button
						className="w-fit text-destructive"
						variant="ghost"
						onClick={() => setSelected([])}
					>
						移出所有分组
					</Button>
				)}
			</div>
			<DialogFooter>
				<Button variant="secondary" onClick={() => dialog.close(null)}>
					取消
				</Button>
				<Button
					onClick={() =>
						dialog.close({
							path: project.path,
							note: note.trim(),
							tags: [
								...new Set(
									tags
										.split(/[,，]/)
										.map((tag) => tag.trim())
										.filter(Boolean),
								),
							],
							groups: selected,
						})
					}
				>
					保存
				</Button>
			</DialogFooter>
		</>
	);
}

export function ProjectPicker({
	projects,
	title = "添加工程",
	dialog,
}: {
	projects: { name: string; path: string }[];
	title?: string;
	dialog: DialogContext<string[] | null>;
}) {
	const [search, setSearch] = useState("");
	const [selected, setSelected] = useState<string[]>([]);
	const visible = projects.filter((project) =>
		project.name
			.toLocaleLowerCase()
			.includes(search.trim().toLocaleLowerCase()),
	);
	return (
		<>
			<DialogTitle>{title}</DialogTitle>
			<Input
				aria-label="搜索工程"
				placeholder="搜索工程…"
				value={search}
				onChange={(event) => setSearch(event.target.value)}
			/>
			<div className="grid grid-cols-2 gap-4">
				<div className="max-h-64 overflow-auto">
					{visible.map((project) => (
						<label key={project.path} className="flex items-center gap-2 py-1">
							<input
								type="checkbox"
								checked={selected.includes(project.path)}
								onChange={(event) =>
									setSelected((paths) =>
										event.target.checked
											? [...paths, project.path]
											: paths.filter((path) => path !== project.path),
									)
								}
							/>
							{project.name}
						</label>
					))}
				</div>
				<div className="max-h-64 overflow-auto">
					<p>已选（{selected.length}）</p>
					{projects
						.filter((project) => selected.includes(project.path))
						.map((project) => (
							<Button
								key={project.path}
								variant="ghost"
								className="block max-w-full truncate"
								onClick={() =>
									setSelected((paths) =>
										paths.filter((path) => path !== project.path),
									)
								}
							>
								{project.name} ×
							</Button>
						))}
				</div>
			</div>
			<DialogFooter>
				<Button variant="secondary" onClick={() => dialog.close(null)}>
					取消
				</Button>
				<Button
					disabled={!selected.length}
					onClick={() => dialog.close(selected)}
				>
					确定
				</Button>
			</DialogFooter>
		</>
	);
}
