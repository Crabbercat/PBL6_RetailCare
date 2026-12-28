import { categoriesEnglish, englishName } from '../pages/catalog/english';
﻿import { readApi } from './errorMessages';
import type { Product } from '../components/ProductCard';
import { catalogApiUrl, catalogAssetUrl, inventoryApiUrl } from './baseUrls';
import { authFetch } from './authFetch';

export type Category = {
	category_id: number;
	parent_id: number | null;
	name: string;
	description: string | null;
};

export type CatalogProduct = Omit<Product, 'price'> & {
	product_id: number;
	variant_id: number | null;
	category_id: number | null;
	category_name: string | null;
	brand: string | null;
	description: string | null;
	status: string | null;
	sku: string | null;
	variant_name: string | null;
	specifications: string | null;
	price: number | null;
	quantity: number;
};

type CatalogProductRow = {
	product_id: number;
	category_id: number | null;
	name: string;
	brand: string | null;
	description: string | null;
	status: string | null;
};

type VariantRow = {
	variant_id: number;
	product_id: number;
	sku: string | null;
	name: string | null;
	specifications: string | null;
	status: string | null;
	image_url: string | null;
};

type PriceRow = {
	variant_id: number;
	price: number;
	start_at: string | null;
	end_at: string | null;
};

type InventoryRow = {
	variant_id: number;
	quantity: number;
};

const hiddenCategoryNames = new Set(['phones and tablets', 'retailcare demo products', 'television', 'televisions']);
const categoryAliases: Record<string, string> = {
 ...categoriesEnglish,
	'mobile phones': 'Phones',
	'computer accessories': 'Accessories',
};

function normalizeCategories(categories: Category[]) {
	const normalized = new Map<string, Category>();
	for (const category of categories) {
		const lowerName = category.name.trim().toLocaleLowerCase();
		if (hiddenCategoryNames.has(lowerName)) continue;
		const name = categoryAliases[lowerName] ?? category.name.trim();
		const next = { ...category, name };
		const existing = normalized.get(name.toLocaleLowerCase());
		if (!existing || existing.name !== name) normalized.set(name.toLocaleLowerCase(), next);
	}
	return [...normalized.values()];
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
	const response = await authFetch(catalogApiUrl(path), { signal });
	return readApi<T>(response, path);
}

export function getCategories(signal?: AbortSignal) {
	return getJson<Category[]>('/categories', signal).then(normalizeCategories);
}

export async function getProducts(
	filters: { categoryId?: string; brand?: string; includeInactive?: boolean } = {},
	signal?: AbortSignal,
): Promise<CatalogProduct[]> {
	const [products, categories, variants, prices, inventory] = await Promise.all([
		getJson<CatalogProductRow[]>('/products', signal),
		getJson<Category[]>('/categories', signal),
		getJson<VariantRow[]>('/product_variants', signal),
		getJson<PriceRow[]>('/product_prices', signal),
		authFetch(inventoryApiUrl(''), { signal }).then(async (response) => {
			return readApi<InventoryRow[]>(response, 'inventory');
		}),
	]);
	const categoryNames = new Map(normalizeCategories(categories).map((category) => [category.category_id, category.name]));
	const now = Date.now();
	const eligiblePrices = prices
		.filter((price) => {
			const start = price.start_at ? Date.parse(price.start_at) : Number.NEGATIVE_INFINITY;
			const end = price.end_at ? Date.parse(price.end_at) : Number.POSITIVE_INFINITY;
			return start <= now && now < end;
		})
		.sort((left, right) => {
			const leftStart = left.start_at ? Date.parse(left.start_at) : Number.NEGATIVE_INFINITY;
			const rightStart = right.start_at ? Date.parse(right.start_at) : Number.NEGATIVE_INFINITY;
			return rightStart - leftStart;
		});

	const categoryId = filters.categoryId === undefined ? undefined : Number(filters.categoryId);
	const brand = filters.brand?.trim().toLocaleLowerCase();
	return products
		.filter((product) => (categoryId === undefined || product.category_id === categoryId)
			&& (!brand || product.brand?.trim().toLocaleLowerCase() === brand)
			&& (filters.includeInactive || product.status !== 'INACTIVE'))
		.flatMap<CatalogProduct>((product) => {
			const productVariants = variants.filter((variant) => variant.product_id === product.product_id);
			if (productVariants.length === 0) {
				return [{
					id: product.product_id,
					product_id: product.product_id,
					variant_id: null,
					category_id: product.category_id,
					category_name: product.category_id === null ? null : categoryNames.get(product.category_id) ?? null,
					name: filters.includeInactive ? product.name : englishName(product.name),
					brand: product.brand,
					description: product.description,
					status: product.status,
					sku: null,
					variant_name: null,
					specifications: null,
					image: undefined,
					price: null,
					quantity: 0,
				}];
			}
			// Customers only see variants that are still sold; admin screens ask for all of them.
			return productVariants.filter((variant) => filters.includeInactive || variant.status !== 'INACTIVE').map((variant) => {
				const activePrice = eligiblePrices.find((price) => price.variant_id === variant.variant_id);
				const regular = activePrice?.end_at
					? eligiblePrices.find(row => row.variant_id === variant.variant_id && !row.end_at)
					: undefined;
				const quantity = inventory
					.filter((row) => row.variant_id === variant.variant_id)
					.reduce((total, row) => total + row.quantity, 0);
				return {
					id: variant.variant_id,
					product_id: product.product_id,
					variant_id: variant.variant_id,
					category_id: product.category_id,
					category_name: product.category_id === null ? null : categoryNames.get(product.category_id) ?? null,
					name: filters.includeInactive ? product.name : englishName(product.name),
					brand: product.brand,
					description: product.description,
					status: product.status === 'INACTIVE' ? product.status : variant.status ?? product.status,
					sku: variant.sku,
					variant_name: variant.name,
					specifications: variant.specifications,
					image: catalogAssetUrl(variant.image_url),
					price: activePrice ? Number(activePrice.price) : null,
					oldPrice: regular && activePrice && Number(regular.price) > Number(activePrice.price)
						? Number(regular.price) : undefined,
					quantity,
				};
			});
		});
}
