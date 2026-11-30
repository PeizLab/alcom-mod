import { invoke } from "@tauri-apps/api/core";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";

export type ResourceScope = "packages" | "repositories";
export type ResourceGroup = { id: string; name: string; collapsed: boolean };
export type ResourceItem = {
	favorite: boolean;
	note: string;
	groups: string[];
};
export type ResourceOrganizationData = {
	groups: ResourceGroup[];
	order: string[];
	favoritesCollapsed: boolean;
	ungroupedCollapsed: boolean;
	groupByRepository: boolean;
	items: Record<string, ResourceItem>;
};

export type ResourceOrganization = {
	data: ResourceOrganizationData;
	change: (
		apply: (previous: ResourceOrganizationData) => ResourceOrganizationData,
	) => Promise<void>;
	ready: boolean;
};

export type ResourceSection<T> = ResourceGroup & {
	items: T[];
	system: boolean;
};

export const resourceFavorites = "__favorites__";
export const resourceUngrouped = "__ungrouped__";

const emptyOrganization: ResourceOrganizationData = {
	groups: [],
	order: [],
	favoritesCollapsed: false,
	ungroupedCollapsed: false,
	groupByRepository: false,
	items: {},
};
const emptyResource: ResourceItem = { favorite: false, note: "", groups: [] };
const pending = new Map<ResourceScope, Promise<void>>();

const resourceQuery = (scope: ResourceScope) =>
	queryOptions({
		queryKey: ["resourceOrganization", scope],
		staleTime: Number.POSITIVE_INFINITY,
		queryFn: () =>
			invoke<ResourceOrganizationData>("environment_resource_organization", {
				scope,
			}),
	});

export function useResourceOrganization(
	scope: ResourceScope,
): ResourceOrganization {
	const client = useQueryClient();
	const options = resourceQuery(scope);
	const query = useQuery(options);
	const change: ResourceOrganization["change"] = (apply) => {
		const request = (pending.get(scope) ?? Promise.resolve()).then(async () => {
			const previous =
				client.getQueryData(options.queryKey) ??
				(await client.fetchQuery(options));
			if (!previous) throw new Error("读取分类设置失败");
			const organization = apply(previous);
			await invoke("environment_set_resource_organization", {
				scope,
				organization,
			});
			client.setQueryData(options.queryKey, organization);
		});
		pending.set(
			scope,
			request.catch(() => {}),
		);
		return request;
	};
	return {
		data: query.data ?? emptyOrganization,
		change,
		ready: Boolean(query.data),
	};
}

export function resourceItem(
	data: ResourceOrganizationData,
	key: string,
): ResourceItem {
	const item = data.items[key];
	return item && Array.isArray(item.groups) ? item : emptyResource;
}

export function setResourceItem(
	data: ResourceOrganizationData,
	key: string,
	item: ResourceItem,
): ResourceOrganizationData {
	const items = { ...data.items, [key]: item };
	if (!item.favorite && !item.note && item.groups.length === 0)
		delete items[key];
	return { ...data, items };
}

export function repositoryOrganizationKey(
	id: string,
	url?: string | null,
): string {
	return id || url || "__local_repository__";
}

export function resourceOrder(data: ResourceOrganizationData): string[] {
	const fallback = [
		resourceFavorites,
		...data.groups.map((group) => group.id),
		resourceUngrouped,
	];
	const valid = new Set(fallback);
	return [
		...new Set([...data.order.filter((id) => valid.has(id)), ...fallback]),
	];
}

export function resourceSections<T>(
	data: ResourceOrganizationData,
	items: readonly T[],
	key: (item: T) => string,
	searching = false,
): ResourceSection<T>[] {
	const user = new Map(
		data.groups
			.map<ResourceSection<T>>((group) => ({
				...group,
				items: [],
				system: false,
			}))
			.map((group) => [group.id, group]),
	);
	const favorites: ResourceSection<T> = {
		id: resourceFavorites,
		name: "星标收藏",
		collapsed: data.favoritesCollapsed,
		items: [],
		system: true,
	};
	const ungrouped: ResourceSection<T> = {
		id: resourceUngrouped,
		name: "未分类",
		collapsed: data.ungroupedCollapsed,
		items: [],
		system: true,
	};

	for (const item of items) {
		const metadata = resourceItem(data, key(item));
		if (metadata.favorite) favorites.items.push(item);
		const groups = [...new Set(metadata.groups)].filter((id) => user.has(id));
		if (groups.length === 0) ungrouped.items.push(item);
		for (const group of groups) user.get(group)?.items.push(item);
	}
	const sections = new Map(user);
	sections.set(favorites.id, favorites);
	sections.set(ungrouped.id, ungrouped);
	return resourceOrder(data).flatMap((id) => {
		const section = sections.get(id);
		if (
			!section ||
			(section.items.length === 0 && (section.system || searching))
		)
			return [];
		return [{ ...section, collapsed: !searching && section.collapsed }];
	});
}
