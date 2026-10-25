import type { Product } from '../components/ProductCard';
import { inventoryApiUrl } from './baseUrls';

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

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
	const response = await fetch(inventoryApiUrl(path), { signal });
	if (!response.ok) {
		throw new Error(`Inventory API ${path} failed with status ${response.status}`);
	}
	return response.json() as Promise<T>;
}

export function getCategories(signal?: AbortSignal) {
	return getJson<Category[]>('/api/categories', signal);
}

export async function getProducts(
	filters: { categoryId?: string } = {},
	signal?: AbortSignal,
): Promise<CatalogProduct[]> {
	const [products, variants, prices, inventory] = await Promise.all([
		getJson<CatalogProductRow[]>('/api/products', signal),
		getJson<VariantRow[]>('/api/product_variants', signal),
		getJson<PriceRow[]>('/api/product_prices', signal),
		getJson<InventoryRow[]>('/inventory', signal),
	]);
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
	return products
		.filter((product) => categoryId === undefined || product.category_id === categoryId)
		.flatMap<CatalogProduct>((product) => {
			const productVariants = variants.filter((variant) => variant.product_id === product.product_id);
			if (productVariants.length === 0) {
				return [{
					id: product.product_id,
					product_id: product.product_id,
					variant_id: null,
					category_id: product.category_id,
					name: product.name,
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
			return productVariants.map((variant) => {
				const activePrice = eligiblePrices.find((price) => price.variant_id === variant.variant_id);
				const quantity = inventory
					.filter((row) => row.variant_id === variant.variant_id)
					.reduce((total, row) => total + row.quantity, 0);
				return {
					id: variant.variant_id,
					product_id: product.product_id,
					variant_id: variant.variant_id,
					category_id: product.category_id,
					name: product.name,
					brand: product.brand,
					description: product.description,
					status: variant.status ?? product.status,
					sku: variant.sku,
					variant_name: variant.name,
					specifications: variant.specifications,
					image: variant.image_url ?? undefined,
					price: activePrice ? Number(activePrice.price) : null,
					quantity,
				};
			});
		});
}
