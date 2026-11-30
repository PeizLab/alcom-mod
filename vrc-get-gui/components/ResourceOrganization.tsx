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
	useId,
	useContext,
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
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { type DialogContext, openSingleDialog } from "@/lib/dialog";
import {
	type ResourceGroup,
	type ResourceItem,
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
	searching = false,
}: {
	organization: ResourceOrganization;
	section: ResourceSection<unknown>;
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
		const result = await openSingleDialog(EditResourceItemDialog, {
			itemName,
			item,
			groups: organization.data.groups,
		});
		if (!result) return;
		await organization.change((data) => {
			const allowed = new Set(data.groups.map((group) => group.id));
			return setResourceItem(data, itemKey, {
				...resourceItem(data, itemKey),
				note: result.note,
				groups: result.groups.filter((id) => allowed.has(id)),
			});
		});
	};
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
			<Button
				type="button"
				size="icon"
				variant="ghost"
				className="size-7"
				title="编辑备注和分类"
				aria-label={`${itemName}编辑备注和分类`}
				disabled={!organization.ready}
				onClick={() => void edit().catch(toastThrownError)}
			>
				<Ellipsis className="size-4" />
			</Button>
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

function EditResourceItemDialog({
	itemName,
	item,
	groups,
	dialog,
}: {
	itemName: string;
	item: ResourceItem;
	groups: ResourceGroup[];
	dialog: DialogContext<Pick<ResourceItem, "note" | "groups"> | null>;
}) {
	const noteId = useId();
	const [note, setNote] = useState(item.note);
	const [selected, setSelected] = useState(item.groups);
	return (
		<>
			<DialogTitle>编辑「{itemName}」的备注和分类</DialogTitle>
			<label htmlFor={noteId} className="grid gap-1">
				备注
				<Input
					id={noteId}
					value={note}
					onChange={(event) => setNote(event.target.value)}
				/>
			</label>
			{groups.length > 0 && (
				<div className="grid gap-1">
					<p>所属分类</p>
					<div className="flex flex-wrap gap-2">
						{groups.map((group) => {
							const active = selected.includes(group.id);
							return (
								<Button
									key={group.id}
									size="sm"
									variant={active ? "default" : "secondary"}
									aria-pressed={active}
									onClick={() =>
										setSelected((current) =>
											active
												? current.filter((id) => id !== group.id)
												: [...current, group.id],
										)
									}
								>
									{active ? "✓ " : ""}
									{group.name}
								</Button>
							);
						})}
					</div>
				</div>
			)}
			<DialogFooter>
				<Button variant="secondary" onClick={() => dialog.close(null)}>
					取消
				</Button>
				<Button
					onClick={() => dialog.close({ note: note.trim(), groups: selected })}
				>
					保存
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
