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
import {
	ChevronDown,
	ChevronRight,
	Ellipsis,
	FolderPlus,
	Star,
} from "lucide-react";
import {
	createContext,
	type ReactNode,
	useContext,
	useId,
	useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
	DialogDescription,
	DialogFooter,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { type DialogContext, openSingleDialog } from "@/lib/dialog";
import {
	type ResourceOrganization,
	type ResourceSection,
	resourceFavorites,
	resourceItem,
	resourceOrder,
	resourceUngrouped,
	setResourceItem,
} from "@/lib/resource-organization";
import { toastThrownError } from "@/lib/toast";

const DragEnabled = createContext(false);

type ResourceChoice = { key: string; name: string; detail?: string | null };

export function ResourceGroupDragContext({
	organization,
	sectionIds,
	disabled = false,
	children,
}: {
	organization: ResourceOrganization;
	sectionIds: string[];
	disabled?: boolean;
	children: ReactNode;
}) {
	const sensors = useSensors(
		useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);
	const move = ({ active, over }: DragEndEvent) => {
		if (disabled || !over || active.id === over.id) return;
		void organization
			.change((data) => {
				const order = resourceOrder(data);
				const from = order.indexOf(String(active.id));
				const to = order.indexOf(String(over.id));
				return from < 0 || to < 0
					? data
					: { ...data, order: arrayMove(order, from, to) };
			})
			.catch(toastThrownError);
	};
	return (
		<DragEnabled.Provider value={!disabled}>
			<DndContext
				sensors={sensors}
				collisionDetection={closestCenter}
				onDragEnd={move}
			>
				<SortableContext
					items={sectionIds}
					strategy={verticalListSortingStrategy}
				>
					{children}
				</SortableContext>
			</DndContext>
		</DragEnabled.Provider>
	);
}

export function ResourceGroupHeader({
	organization,
	section,
	choices,
	selection,
	searching = false,
}: {
	organization: ResourceOrganization;
	section: ResourceSection<unknown>;
	choices: ResourceChoice[];
	selection?: ReactNode;
	searching?: boolean;
}) {
	const canDrag = useContext(DragEnabled) && !searching;
	const {
		setNodeRef,
		setActivatorNodeRef,
		attributes,
		listeners,
		transform,
		transition,
		isDragging,
	} = useSortable({ id: section.id, disabled: !canDrag });
	const toggle = () =>
		organization.change((data) => {
			if (section.id === resourceFavorites)
				return { ...data, favoritesCollapsed: !data.favoritesCollapsed };
			if (section.id === resourceUngrouped)
				return { ...data, ungroupedCollapsed: !data.ungroupedCollapsed };
			return {
				...data,
				groups: data.groups.map((group) =>
					group.id === section.id
						? { ...group, collapsed: !group.collapsed }
						: group,
				),
			};
		});
	const reorder = (first: boolean) =>
		organization.change((data) => {
			const rest = resourceOrder(data).filter((id) => id !== section.id);
			return {
				...data,
				order: first ? [section.id, ...rest] : [...rest, section.id],
			};
		});
	const rename = async () => {
		const name = await openSingleDialog(GroupNameDialog, {
			title: "重命名分类",
			name: section.name,
		});
		if (name)
			await organization.change((data) => ({
				...data,
				groups: data.groups.map((group) =>
					group.id === section.id ? { ...group, name } : group,
				),
			}));
	};
	const add = async () => {
		const candidates = choices.filter(
			(choice) =>
				!resourceItem(organization.data, choice.key).groups.includes(
					section.id,
				),
		);
		const selected = await openSingleDialog(AddResourceItemsDialog, {
			name: section.name,
			choices: [
				...new Map(candidates.map((choice) => [choice.key, choice])).values(),
			],
		});
		if (!selected) return;
		await organization.change((data) => {
			if (!data.groups.some((group) => group.id === section.id)) return data;
			const items = { ...data.items };
			for (const key of selected) {
				const item = resourceItem(data, key);
				if (!item.groups.includes(section.id))
					items[key] = { ...item, groups: [...item.groups, section.id] };
			}
			return { ...data, items };
		});
	};
	const remove = async (deleteGroup: boolean) => {
		const confirmed = await openSingleDialog(ConfirmCategoryChange, {
			name: section.name,
			deleteGroup,
		});
		if (!confirmed) return;
		await organization.change((data) => {
			const items = { ...data.items };
			for (const [key, item] of Object.entries(data.items)) {
				if (!item.groups.includes(section.id)) continue;
				const groups = item.groups.filter((id) => id !== section.id);
				if (item.favorite || item.note || groups.length)
					items[key] = { ...item, groups };
				else delete items[key];
			}
			return {
				...data,
				items,
				groups: deleteGroup
					? data.groups.filter((group) => group.id !== section.id)
					: data.groups,
				order: deleteGroup
					? data.order.filter((id) => id !== section.id)
					: data.order,
			};
		});
	};
	const run = (action: () => Promise<void>) => () =>
		void action().catch(toastThrownError);

	return (
		<div
			ref={setNodeRef}
			className="relative flex min-h-8 items-center bg-background"
			style={{
				transform: CSS.Translate.toString(transform),
				transition,
				zIndex: isDragging ? 20 : undefined,
			}}
		>
			<Button
				type="button"
				variant="ghost"
				size="icon"
				className="size-7 shrink-0"
				disabled={searching || !organization.ready}
				aria-label={
					section.collapsed ? `展开${section.name}` : `折叠${section.name}`
				}
				aria-expanded={!section.collapsed}
				onClick={run(toggle)}
			>
				{section.collapsed ? (
					<ChevronRight className="size-4" />
				) : (
					<ChevronDown className="size-4" />
				)}
			</Button>
			{selection}
			<div
				ref={setActivatorNodeRef}
				{...(canDrag ? attributes : {})}
				{...(canDrag ? listeners : {})}
				className={
					"flex min-w-0 flex-1 items-center justify-between gap-3 px-1 " +
					(canDrag
						? "cursor-grab touch-none select-none active:cursor-grabbing"
						: "")
				}
			>
				<span className="truncate">{section.name}</span>
				<span className="text-sm text-muted-foreground">
					{section.items.length}
				</span>
			</div>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="ghost"
						size="icon"
						className="size-7 shrink-0"
						aria-label={`${section.name}的操作`}
					>
						<Ellipsis className="size-4" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">
					<DropdownMenuItem
						disabled={searching || !organization.ready}
						onSelect={run(() => reorder(true))}
					>
						置顶
					</DropdownMenuItem>
					<DropdownMenuItem
						disabled={searching || !organization.ready}
						onSelect={run(() => reorder(false))}
					>
						置底
					</DropdownMenuItem>
					{!section.system && (
						<>
							<DropdownMenuSeparator />
							<DropdownMenuItem
								onSelect={run(add)}
								disabled={!organization.ready}
							>
								添加条目
							</DropdownMenuItem>
							<DropdownMenuItem
								onSelect={run(rename)}
								disabled={!organization.ready}
							>
								重命名
							</DropdownMenuItem>
							<DropdownMenuItem
								onSelect={run(() => remove(false))}
								disabled={
									!Object.values(organization.data.items).some((item) =>
										item.groups.includes(section.id),
									)
								}
							>
								移出所有条目
							</DropdownMenuItem>
							<DropdownMenuItem
								className="text-destructive"
								onSelect={run(() => remove(true))}
								disabled={!organization.ready}
							>
								删除分类
							</DropdownMenuItem>
						</>
					)}
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
}

export function AddResourceGroupButton({
	organization,
}: {
	organization: ResourceOrganization;
}) {
	const create = async () => {
		const name = await openSingleDialog(GroupNameDialog, {
			title: "新建分类",
			name: "",
		});
		if (!name) return;
		const id = crypto.randomUUID();
		await organization.change((data) => ({
			...data,
			groups: [...data.groups, { id, name, collapsed: false }],
			order: [id, ...resourceOrder(data)],
		}));
	};
	return (
		<Button
			type="button"
			variant="ghost"
			size="icon"
			disabled={!organization.ready}
			title="新建分类"
			aria-label="新建分类"
			onClick={() => void create().catch(toastThrownError)}
		>
			<FolderPlus className="size-5" />
		</Button>
	);
}

export function ResourceItemActions({
	organization,
	itemKey,
	itemName,
}: {
	organization: ResourceOrganization;
	itemKey: string;
	itemName: string;
}) {
	const item = resourceItem(organization.data, itemKey);
	const star = () =>
		organization.change((data) => {
			const fresh = resourceItem(data, itemKey);
			return setResourceItem(data, itemKey, {
				...fresh,
				favorite: !fresh.favorite,
			});
		});
	const edit = async () => {
		const note = await openSingleDialog(EditResourceNoteDialog, {
			itemName,
			note: item.note,
		});
		if (note === null) return;
		await organization.change((data) =>
			setResourceItem(data, itemKey, {
				...resourceItem(data, itemKey),
				note,
			}),
		);
	};
	const setGroup = (groupId: string, checked: boolean) =>
		organization.change((data) => {
			if (!data.groups.some((group) => group.id === groupId)) return data;
			const fresh = resourceItem(data, itemKey);
			const groups = fresh.groups.filter((id) => id !== groupId);
			if (checked) groups.push(groupId);
			return setResourceItem(data, itemKey, { ...fresh, groups });
		});
	return (
		<div className="flex shrink-0 gap-1">
			<Button
				type="button"
				size="icon"
				variant="ghost"
				className="size-7"
				aria-pressed={item.favorite}
				disabled={!organization.ready}
				aria-label={itemName + (item.favorite ? "取消星标" : "加星")}
				onClick={() => void star().catch(toastThrownError)}
			>
				<Star className={item.favorite ? "size-4 fill-current" : "size-4"} />
			</Button>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						type="button"
						size="icon"
						variant="ghost"
						className="size-7"
						title="编辑备注和分类"
						aria-label={`${itemName}编辑备注和分类`}
						disabled={!organization.ready}
					>
						<Ellipsis className="size-4" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="end"
					className="max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto"
				>
					<DropdownMenuItem
						onSelect={() => void edit().catch(toastThrownError)}
					>
						编辑备注
					</DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuLabel>所属分类</DropdownMenuLabel>
					{organization.data.groups.map((group) => (
						<DropdownMenuCheckboxItem
							key={group.id}
							checked={item.groups.includes(group.id)}
							onSelect={(event) => event.preventDefault()}
							onCheckedChange={(checked) =>
								void setGroup(group.id, checked).catch(toastThrownError)
							}
						>
							{group.name}
						</DropdownMenuCheckboxItem>
					))}
					{organization.data.groups.length === 0 && (
						<DropdownMenuItem disabled>暂无分类</DropdownMenuItem>
					)}
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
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
			className="grid gap-3"
			onSubmit={(event) => {
				event.preventDefault();
				if (value.trim()) dialog.close(value.trim());
			}}
		>
			<DialogTitle>{title}</DialogTitle>
			<Input
				autoFocus
				aria-label="分类名称"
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

function EditResourceNoteDialog({
	itemName,
	note: initialNote,
	dialog,
}: {
	itemName: string;
	note: string;
	dialog: DialogContext<string | null>;
}) {
	const noteId = useId();
	const [note, setNote] = useState(initialNote);
	return (
		<form
			className="grid gap-3"
			onSubmit={(event) => {
				event.preventDefault();
				dialog.close(note.trim());
			}}
		>
			<DialogTitle>编辑「{itemName}」的备注</DialogTitle>
			<label htmlFor={noteId} className="grid gap-1">
				备注
				<Input
					id={noteId}
					value={note}
					onChange={(event) => setNote(event.target.value)}
				/>
			</label>
			<DialogFooter>
				<Button
					type="button"
					variant="secondary"
					onClick={() => dialog.close(null)}
				>
					取消
				</Button>
				<Button type="submit">保存</Button>
			</DialogFooter>
		</form>
	);
}

function AddResourceItemsDialog({
	name,
	choices,
	dialog,
}: {
	name: string;
	choices: ResourceChoice[];
	dialog: DialogContext<string[] | null>;
}) {
	const [search, setSearch] = useState("");
	const [selected, setSelected] = useState<string[]>([]);
	const keyword = search.trim().toLowerCase();
	const visible = choices.filter(({ name, detail }) =>
		[name, detail].some((value) => value?.toLowerCase().includes(keyword)),
	);
	return (
		<>
			<DialogTitle>添加条目到「{name}」</DialogTitle>
			{choices.length > 0 && (
				<Input
					aria-label="搜索条目"
					placeholder="搜索条目…"
					value={search}
					onChange={(event) => setSearch(event.target.value)}
				/>
			)}
			<div className="max-h-64 overflow-y-auto">
				{visible.length === 0 && (
					<p className="text-muted-foreground">
						{choices.length === 0 ? "没有可添加的条目" : "没有匹配的条目"}
					</p>
				)}
				{visible.map(({ key, name, detail }) => (
					<label
						key={key}
						className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-accent"
					>
						<input
							type="checkbox"
							checked={selected.includes(key)}
							onChange={(event) => {
								const checked = event.target.checked;
								setSelected((keys) =>
									checked ? [...keys, key] : keys.filter((id) => id !== key),
								);
							}}
						/>
						<span className="min-w-0">
							<span className="block break-all">{name}</span>
							{detail && (
								<span className="block break-all text-xs text-muted-foreground">
									{detail}
								</span>
							)}
						</span>
					</label>
				))}
			</div>
			<DialogFooter>
				<Button variant="secondary" onClick={() => dialog.close(null)}>
					取消
				</Button>
				<Button
					disabled={!selected.length}
					onClick={() => dialog.close(selected)}
				>
					添加（{selected.length}）
				</Button>
			</DialogFooter>
		</>
	);
}

function ConfirmCategoryChange({
	name,
	deleteGroup,
	dialog,
}: {
	name: string;
	deleteGroup: boolean;
	dialog: DialogContext<boolean>;
}) {
	return (
		<>
			<DialogTitle>
				{deleteGroup ? `删除「${name}」？` : `移出「${name}」的所有条目？`}
			</DialogTitle>
			<DialogDescription>条目和它们的其他分类会保留。</DialogDescription>
			<DialogFooter>
				<Button variant="secondary" onClick={() => dialog.close(false)}>
					取消
				</Button>
				<Button variant="destructive" onClick={() => dialog.close(true)}>
					{deleteGroup ? "删除分类" : "移出"}
				</Button>
			</DialogFooter>
		</>
	);
}
