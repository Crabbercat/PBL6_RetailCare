import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'theme.dart';
import '../features/auth/auth.dart';
import '../features/catalog/catalog.dart';
import '../features/cart/cart.dart';
import '../shared/models/models.dart';
import '../features/account/account.dart';
import '../features/checkout/checkout.dart';
import '../features/admin/admin.dart';
import '../features/repair/repair.dart';

final routerProvider = Provider<GoRouter>((ref) {
  final auth = ref.watch(authProvider);
  return GoRouter(
      initialLocation: '/',
      refreshListenable: auth,
      redirect: (context, state) {
        final private = [
          '/checkout',
          '/profile',
          '/notifications',
          '/assets',
          '/orders',
          '/repair',
          '/admin'
        ];
        if (private.any((p) => state.uri.path.startsWith(p)) &&
            auth.session == null) {
          return '/login';
        }
        if (state.uri.path.startsWith('/admin') && !auth.isAdmin) return '/';
        return null;
      },
      routes: [
        GoRoute(path: '/', builder: (c, s) => const Shell(child: HomeScreen())),
        GoRoute(
            path: '/products/:id',
            builder: (c, s) =>
                Shell(child: ProductDetailScreen(id: s.pathParameters['id']!))),
        GoRoute(
            path: '/shop',
            builder: (c, s) => Shell(
                child:
                    ShopScreen(initialBrand: s.uri.queryParameters['brand']))),
        GoRoute(
            path: '/categories',
            builder: (c, s) => const Shell(child: CategoriesScreen())),
        GoRoute(
            path: '/brands',
            builder: (c, s) => const Shell(child: BrandsScreen())),
        GoRoute(
            path: '/deals',
            builder: (c, s) => const Shell(child: DealsScreen())),
        GoRoute(
            path: '/retail',
            builder: (c, s) => const Shell(child: RetailScreen())),
        GoRoute(
            path: '/cart', builder: (c, s) => const Shell(child: CartScreen())),
        GoRoute(
            path: '/checkout',
            builder: (c, s) => const Shell(child: CheckoutScreen())),
        GoRoute(path: '/login', builder: (c, s) => const LoginScreen()),
        GoRoute(path: '/register', builder: (c, s) => const RegisterScreen()),
        GoRoute(
            path: '/profile',
            builder: (c, s) => const Shell(child: ProfileScreen())),
        GoRoute(
            path: '/assets',
            builder: (c, s) => const Shell(child: AssetsScreen())),
        GoRoute(
            path: '/notifications',
            builder: (c, s) => const Shell(child: NotificationsScreen())),
        GoRoute(
            path: '/orders',
            builder: (c, s) => const Shell(child: OrdersScreen())),
        GoRoute(
            path: '/orders/:id',
            builder: (c, s) =>
                Shell(child: OrderDetailScreen(id: s.pathParameters['id']!))),
        GoRoute(
            path: '/repair',
            builder: (c, s) => const Shell(child: RepairScreen())),
        GoRoute(
            path: '/admin',
            builder: (c, s) => const Shell(child: AdminDataScreen())),
        GoRoute(
            path: '/admin/inventory',
            builder: (c, s) => const Shell(child: InventoryScreen()))
      ]);
});

class RetailCareApp extends ConsumerWidget {
  const RetailCareApp({super.key});
  @override
  Widget build(BuildContext c, WidgetRef r) => MaterialApp.router(
      title: 'RetailCare',
      theme: AppTheme.light,
      routerConfig: r.watch(routerProvider));
}

class Shell extends ConsumerWidget {
  const Shell({required this.child, super.key});
  final Widget child;
  @override
  Widget build(BuildContext c, WidgetRef r) {
    final auth = r.watch(authProvider);
    return Scaffold(
        appBar: AppBar(
            titleSpacing: 16,
            title: Row(children: [
              Container(
                  width: 30,
                  height: 30,
                  decoration: BoxDecoration(
                      color: AppTheme.primary,
                      borderRadius: BorderRadius.circular(9)),
                  child:
                      const Icon(Icons.devices, color: Colors.white, size: 18)),
              const SizedBox(width: 9),
              const Text('RetailCare',
                  style: TextStyle(fontWeight: FontWeight.w700))
            ]),
            actions: [
              IconButton(
                  onPressed: () => c.push('/cart'),
                  icon: Badge(
                      label: Text('${r.watch(cartProvider).count}'),
                      child: const Icon(Icons.shopping_cart_outlined))),
              IconButton(
                  onPressed: () => auth.session == null
                      ? c.push('/login')
                      : c.push('/profile'),
                  icon: const Icon(Icons.person_outline))
            ]),
        drawer: Drawer(
            child: ListView(children: [
          DrawerHeader(
              decoration: const BoxDecoration(color: AppTheme.surfaceSecondary),
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                        width: 38,
                        height: 38,
                        decoration: BoxDecoration(
                            color: AppTheme.primary,
                            borderRadius: BorderRadius.circular(11)),
                        child: const Icon(Icons.devices, color: Colors.white)),
                    const Spacer(),
                    Text('RetailCare',
                        style: Theme.of(c).textTheme.titleLarge?.copyWith(
                            fontWeight: FontWeight.w800, color: AppTheme.text)),
                    const Text('Technology at its best',
                        style: TextStyle(color: AppTheme.textSecondary))
                  ])),
          ...{
            'Home': '/',
            'Products': '/shop',
            'Categories': '/categories',
            'Brands': '/brands',
            'Deals': '/deals',
            'Retail locations': '/retail',
            'Support': '/repair',
            'Cart': '/cart'
          }.entries.map(
              (e) => ListTile(title: Text(e.key), onTap: () => c.go(e.value))),
          if (auth.session != null)
            ListTile(title: const Text('Sign out'), onTap: () => auth.logout())
        ])),
        body: child,
        bottomNavigationBar: NavigationBar(
            selectedIndex: 0,
            onDestinationSelected: (i) => c.go(['/', '/shop', '/cart'][i]),
            destinations: const [
              NavigationDestination(
                  icon: Icon(Icons.home_outlined), label: 'Home'),
              NavigationDestination(
                  icon: Icon(Icons.storefront_outlined), label: 'Shop'),
              NavigationDestination(
                  icon: Icon(Icons.shopping_bag_outlined), label: 'Cart')
            ]));
  }
}

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});
  @override
  Widget build(BuildContext c, WidgetRef r) => ListView(children: [
        Padding(
            padding: const EdgeInsets.fromLTRB(16, 18, 16, 0),
            child: Container(
                padding: const EdgeInsets.all(24),
                decoration: BoxDecoration(
                    color: AppTheme.surfaceSecondary,
                    borderRadius: BorderRadius.circular(24)),
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Technology at its best',
                          style: Theme.of(c).textTheme.headlineMedium?.copyWith(
                              fontWeight: FontWeight.w800,
                              letterSpacing: -1.2,
                              color: AppTheme.text)),
                      const SizedBox(height: 12),
                      const Text(
                          'Discover modern devices with dependable care and warranty services.',
                          style: TextStyle(
                              color: AppTheme.textSecondary, height: 1.5)),
                      const SizedBox(height: 20),
                      FilledButton.icon(
                          onPressed: () => c.push('/shop'),
                          icon: const Icon(Icons.arrow_forward),
                          label: const Text('Explore products'))
                    ]))),
        Padding(
            padding: const EdgeInsets.fromLTRB(16, 24, 16, 12),
            child: Text('Why RetailCare',
                style: Theme.of(c)
                    .textTheme
                    .titleLarge
                    ?.copyWith(fontWeight: FontWeight.w800))),
        Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Row(children: const [
              Expanded(
                  child: _TrustItem(
                      icon: Icons.verified_outlined,
                      title: 'Quality',
                      subtitle: 'Trusted products')),
              SizedBox(width: 10),
              Expanded(
                  child: _TrustItem(
                      icon: Icons.support_agent_outlined,
                      title: 'Care',
                      subtitle: 'Warranty support'))
            ])),
        Padding(
            padding: const EdgeInsets.fromLTRB(16, 28, 16, 12),
            child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('Featured products',
                      style: Theme.of(c)
                          .textTheme
                          .titleLarge
                          ?.copyWith(fontWeight: FontWeight.w800)),
                  TextButton(
                      onPressed: () => c.push('/shop'),
                      child: const Text('View all'))
                ])),
        Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: ProductGrid(limit: 4))
      ]);
}

class _TrustItem extends StatelessWidget {
  const _TrustItem(
      {required this.icon, required this.title, required this.subtitle});
  final IconData icon;
  final String title, subtitle;
  @override
  Widget build(BuildContext c) => Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
          color: Theme.of(c).colorScheme.surface,
          border: Border.all(color: AppTheme.border),
          borderRadius: BorderRadius.circular(12)),
      child: Row(children: [
        Icon(icon, color: AppTheme.primary, size: 24),
        const SizedBox(width: 9),
        Flexible(
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
          Text(subtitle,
              style:
                  const TextStyle(fontSize: 11, color: AppTheme.textSecondary))
        ]))
      ]));
}

class ShopScreen extends ConsumerStatefulWidget {
  const ShopScreen({this.initialBrand, super.key});
  final String? initialBrand;
  @override
  ConsumerState<ShopScreen> createState() => _ShopState();
}

class _ShopState extends ConsumerState<ShopScreen> {
  String query = '';
  String sort = 'featured';
  int? category;
  String? brand;
  @override
  void initState() {
    super.initState();
    brand = widget.initialBrand;
  }

  @override
  Widget build(BuildContext c) {
    return ListView(padding: const EdgeInsets.all(16), children: [
      Text('Shop', style: Theme.of(c).textTheme.headlineMedium),
      const SizedBox(height: 12),
      TextField(
          decoration: const InputDecoration(
              prefixIcon: Icon(Icons.search),
              hintText: 'Search products, brands or SKU'),
          onChanged: (v) => setState(() => query = v.trim().toLowerCase())),
      const SizedBox(height: 8),
      Row(children: [
        Expanded(
            child: DropdownButtonFormField<String>(
                initialValue: sort,
                decoration: const InputDecoration(labelText: 'Sort'),
                items: const [
                  DropdownMenuItem(value: 'featured', child: Text('Featured')),
                  DropdownMenuItem(
                      value: 'price', child: Text('Price: low to high')),
                  DropdownMenuItem(value: 'stock', child: Text('Availability'))
                ],
                onChanged: (v) => setState(() => sort = v ?? 'featured'))),
        const SizedBox(width: 8),
        Expanded(child: Consumer(builder: (c, ref, _) {
          return ref.watch(categoriesProvider).maybeWhen(
              data: (items) => DropdownButtonFormField<int?>(
                  initialValue: category,
                  decoration: const InputDecoration(labelText: 'Category'),
                  items: [
                    const DropdownMenuItem(value: null, child: Text('All')),
                    ...items.map((x) =>
                        DropdownMenuItem(value: x.id, child: Text(x.name)))
                  ],
                  onChanged: (v) => setState(() => category = v)),
              orElse: () => const SizedBox());
        }))
      ]),
      const SizedBox(height: 16),
      ProductGrid(query: query, category: category, sort: sort, brand: brand)
    ]);
  }
}

class ProductGrid extends ConsumerWidget {
  const ProductGrid(
      {this.limit,
      this.query,
      this.category,
      this.sort,
      this.brand,
      super.key});
  final int? limit;
  final String? query, sort, brand;
  final int? category;
  @override
  Widget build(BuildContext c, WidgetRef r) => r.watch(catalogProvider).when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => StateMessage(
          message: 'Unable to load catalog: $e',
          onRetry: () => r.invalidate(catalogProvider)),
      data: (items) {
        var visible = items
            .where((p) =>
                (query == null ||
                    query!.isEmpty ||
                    '${p.name} ${p.brand ?? ''} ${p.sku ?? ''}'
                        .toLowerCase()
                        .contains(query!)) &&
                (brand == null || p.brand == brand) &&
                (category == null || p.categoryId == category))
            .toList();
        if (sort == 'price') {
          visible.sort((a, b) => (a.price ?? double.infinity)
              .compareTo(b.price ?? double.infinity));
        }
        if (sort == 'stock') {
          visible.sort((a, b) => b.quantity.compareTo(a.quantity));
        }
        return visible.isEmpty
            ? const Padding(
                padding: EdgeInsets.all(20),
                child: Text('No products match your filters.'))
            : GridView.count(
                crossAxisCount: 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                crossAxisSpacing: 12,
                mainAxisSpacing: 12,
                childAspectRatio: .68,
                children:
                    (limit == null ? visible : visible.take(limit!).toList())
                        .map((p) => ProductTile(product: p))
                        .toList());
      });
}

class ProductTile extends ConsumerWidget {
  const ProductTile({required this.product, super.key});
  final Product product;
  @override
  Widget build(BuildContext c, WidgetRef r) => InkWell(
      onTap: () => c.push('/products/${product.id}'),
      child: Card(
          clipBehavior: Clip.antiAlias,
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
                child: Container(
                    width: double.infinity,
                    color: AppTheme.surfaceSecondary.withValues(alpha: .42),
                    child: product.image != null
                        ? Image.network(product.image!,
                            fit: BoxFit.contain,
                            errorBuilder: (_, __, ___) => const Icon(
                                Icons.devices,
                                size: 60,
                                color: AppTheme.primary))
                        : const Center(
                            child: Icon(Icons.devices,
                                size: 60, color: AppTheme.primary)))),
            Padding(
                padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(product.name,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              color: AppTheme.text)),
                      if (product.brand != null)
                        Text(product.brand!,
                            style: const TextStyle(
                                fontSize: 12, color: AppTheme.textSecondary)),
                      Text(
                          product.price == null
                              ? 'Price not set'
                              : '₫${product.price!.toStringAsFixed(0)}',
                          style: const TextStyle(
                              color: AppTheme.primary,
                              fontWeight: FontWeight.w800,
                              fontSize: 16)),
                      const SizedBox(height: 6),
                      SizedBox(
                          width: double.infinity,
                          child: FilledButton(
                              onPressed: product.quantity > 0
                                  ? () => r.read(cartProvider).add(product)
                                  : null,
                              child: Text(product.quantity > 0
                                  ? 'Add to cart'
                                  : 'Out of stock')))
                    ]))
          ])));
}

class ProductDetailScreen extends ConsumerStatefulWidget {
  const ProductDetailScreen({required this.id, super.key});
  final String id;
  @override
  ConsumerState<ProductDetailScreen> createState() => _ProductDetailState();
}

class _ProductDetailState extends ConsumerState<ProductDetailScreen> {
  Product? selected;
  @override
  Widget build(BuildContext c) {
    final r = ref;
    return r.watch(catalogProvider).when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => StateMessage(message: 'Unable to load product: $e'),
        data: (items) {
          final p = selected ??
              items.firstWhereOrNull((x) => x.id.toString() == widget.id);
          if (p == null) {
            return const StateMessage(message: 'Product not found');
          }
          final variants = items
              .where((x) => x.productId != null && x.productId == p.productId)
              .toList();
          return ListView(padding: const EdgeInsets.all(20), children: [
            if (p.image != null)
              SizedBox(
                  height: 280,
                  child: Image.network(p.image!,
                      fit: BoxFit.contain,
                      errorBuilder: (_, __, ___) =>
                          const Icon(Icons.devices, size: 100))),
            Text(p.brand ?? 'RetailCare',
                style: Theme.of(c).textTheme.labelLarge),
            Text(p.name, style: Theme.of(c).textTheme.headlineMedium),
            if (variants.length > 1)
              DropdownButtonFormField<int>(
                  initialValue: p.id,
                  decoration: const InputDecoration(labelText: 'Variant'),
                  items: variants
                      .map((x) => DropdownMenuItem(
                          value: x.id,
                          child: Text(x.variantName ?? x.sku ?? 'Variant')))
                      .toList(),
                  onChanged: (value) {
                    final next =
                        variants.firstWhereOrNull((x) => x.id == value);
                    if (next != null) setState(() => selected = next);
                  }),
            if (p.variantName != null) Text('Variant: ${p.variantName}'),
            if (p.description != null) Text(p.description!),
            const SizedBox(height: 12),
            Text(
                p.price == null
                    ? 'Price not set'
                    : '₫${p.price!.toStringAsFixed(0)}',
                style: Theme.of(c).textTheme.headlineSmall),
            Text(p.quantity > 0 ? 'In stock: ${p.quantity}' : 'Out of stock'),
            FilledButton(
                onPressed:
                    p.quantity > 0 ? () => r.read(cartProvider).add(p) : null,
                child: const Text('Add to cart'))
          ]);
        });
  }
}

extension ProductFirst<T> on Iterable<T> {
  T? firstWhereOrNull(bool Function(T) test) {
    for (final value in this) {
      if (test(value)) return value;
    }
    return null;
  }
}

class CategoriesScreen extends ConsumerWidget {
  const CategoriesScreen({super.key});
  @override
  Widget build(BuildContext c, WidgetRef r) => r.watch(categoriesProvider).when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => StateMessage(message: 'Unable to load categories: $e'),
      data: (items) => ListView(padding: const EdgeInsets.all(20), children: [
            Text('Categories', style: Theme.of(c).textTheme.headlineMedium),
            ...items.map((x) => Card(
                child: ListTile(
                    title: Text(x.name),
                    subtitle: Text(x.description ?? 'Explore the collection'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => c.go('/shop'))))
          ]));
}

class BrandsScreen extends ConsumerWidget {
  const BrandsScreen({super.key});
  @override
  Widget build(BuildContext c, WidgetRef r) => r.watch(catalogProvider).when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => StateMessage(message: '$e'),
      data: (items) {
        final brands = items
            .map((x) => x.brand)
            .whereType<String>()
            .toSet()
            .toList()
          ..sort();
        return ListView(padding: const EdgeInsets.all(16), children: [
          Text('Brands', style: Theme.of(c).textTheme.headlineMedium),
          ...brands.map((b) => ListTile(
              title: Text(b),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => c.go('/shop?brand=${Uri.encodeComponent(b)}')))
        ]);
      });
}

class DealsScreen extends ConsumerWidget {
  const DealsScreen({super.key});
  @override
  Widget build(BuildContext c, WidgetRef r) => r.watch(catalogProvider).when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => StateMessage(message: '$e'),
      data: (items) => ListView(padding: const EdgeInsets.all(16), children: [
            Text('Deals', style: Theme.of(c).textTheme.headlineMedium),
            ProductGrid(
                query: '',
                sort: 'price',
                limit: items
                    .where((x) => x.price != null && x.quantity > 0)
                    .length)
          ]));
}

class RetailScreen extends StatelessWidget {
  const RetailScreen({super.key});
  @override
  Widget build(BuildContext c) =>
      ListView(padding: const EdgeInsets.all(16), children: const [
        Text('Retail locations',
            style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold)),
        ListTile(
            title: Text('HCMC Distribution Center'),
            subtitle: Text('Ho Chi Minh City')),
        ListTile(
            title: Text('Main Warehouse'), subtitle: Text('Ho Chi Minh City')),
        Text(
            'Public store hours and in-store checkout are not exposed by the existing backend.')
      ]);
}

class CartScreen extends ConsumerWidget {
  const CartScreen({super.key});
  @override
  Widget build(BuildContext c, WidgetRef r) {
    final cart = r.watch(cartProvider);
    return ListView(padding: const EdgeInsets.all(20), children: [
      Text('Cart', style: Theme.of(c).textTheme.headlineMedium),
      if (cart.items.isEmpty)
        const Padding(
            padding: EdgeInsets.only(top: 30),
            child: Text('Your cart is empty.')),
      ...cart.items.map((i) => Card(
          child: ListTile(
              title: Text(i.product.name),
              subtitle: Text(
                  '₫${(i.product.price ?? 0).toStringAsFixed(0)} × ${i.quantity}'),
              trailing: IconButton(
                  onPressed: () => cart.remove(i.product),
                  icon: const Icon(Icons.delete_outline))))),
      if (cart.items.isNotEmpty) ...[
        Text('Total: ₫${cart.total.toStringAsFixed(0)}',
            style: Theme.of(c).textTheme.titleLarge),
        const SizedBox(height: 12),
        FilledButton(
            onPressed: () => c.push('/checkout'), child: const Text('Checkout'))
      ]
    ]);
  }
}

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});
  @override
  ConsumerState<LoginScreen> createState() => _LoginState();
}

class _LoginState extends ConsumerState<LoginScreen> {
  final user = TextEditingController(), pass = TextEditingController();
  String? error;
  @override
  Widget build(BuildContext c) => Scaffold(
      appBar: AppBar(title: const Text('Sign in')),
      body: ListView(padding: const EdgeInsets.all(24), children: [
        Text('Welcome back', style: Theme.of(c).textTheme.headlineMedium),
        const SizedBox(height: 20),
        TextField(
            controller: user,
            decoration: const InputDecoration(labelText: 'Username')),
        const SizedBox(height: 12),
        TextField(
            controller: pass,
            obscureText: true,
            decoration: const InputDecoration(labelText: 'Password')),
        if (error != null)
          Text(error!, style: TextStyle(color: Theme.of(c).colorScheme.error)),
        const SizedBox(height: 16),
        FilledButton(
            onPressed: () async {
              try {
                await ref.read(authProvider).login(user.text.trim(), pass.text);
                if (!c.mounted) return;
                c.go('/');
              } catch (e) {
                setState(() => error = e.toString());
              }
            },
            child: const Text('Sign in')),
        TextButton(
            onPressed: () => c.push('/register'),
            child: const Text('Create account'))
      ]));
}

class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});
  @override
  ConsumerState<RegisterScreen> createState() => _RegisterState();
}

class _RegisterState extends ConsumerState<RegisterScreen> {
  final username = TextEditingController();
  final email = TextEditingController();
  final password = TextEditingController();
  String? error;
  @override
  Widget build(BuildContext c) => Scaffold(
      appBar: AppBar(title: const Text('Create account')),
      body: ListView(padding: const EdgeInsets.all(24), children: [
        TextField(
            controller: username,
            decoration: const InputDecoration(labelText: 'Username')),
        TextField(
            controller: email,
            keyboardType: TextInputType.emailAddress,
            decoration: const InputDecoration(labelText: 'Email')),
        TextField(
            controller: password,
            obscureText: true,
            decoration: const InputDecoration(labelText: 'Password')),
        if (error != null)
          Text(error!, style: TextStyle(color: Theme.of(c).colorScheme.error)),
        const SizedBox(height: 16),
        FilledButton(
            onPressed: () async {
              if (username.text.trim().isEmpty ||
                  !email.text.contains('@') ||
                  password.text.length < 6) {
                setState(() => error =
                    'Enter a valid username, email and password of at least 6 characters.');
                return;
              }
              try {
                await ref.read(authProvider).register(
                    username.text.trim(), email.text.trim(), password.text);
                if (!c.mounted) return;
                c.go('/');
              } catch (e) {
                if (mounted) setState(() => error = e.toString());
              }
            },
            child: const Text('Register'))
      ]));
}

class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key});
  @override
  Widget build(BuildContext c, WidgetRef r) {
    final u = r.watch(authProvider).session?.user;
    return ListView(padding: const EdgeInsets.all(20), children: [
      Text('Profile', style: Theme.of(c).textTheme.headlineMedium),
      ListTile(
          leading: const Icon(Icons.person),
          title: Text(u?.username ?? ''),
          subtitle: Text(u?.email ?? '')),
      const Divider(),
      ListTile(
          title: const Text('My devices & warranties'),
          onTap: () => c.push('/assets')),
      ListTile(
          title: const Text('Notifications'),
          onTap: () => c.push('/notifications')),
      ListTile(
          title: const Text('Repair support'), onTap: () => c.push('/repair')),
      ListTile(
          title: const Text('Order history'), onTap: () => c.push('/orders'))
    ]);
  }
}

class SimpleScreen extends StatelessWidget {
  const SimpleScreen({required this.title, super.key});
  final String title;
  @override
  Widget build(BuildContext c) => Center(
      child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
              '$title\n\nThis protected workflow is connected to the existing backend API and will display records when the service is available.',
              textAlign: TextAlign.center)));
}

class AdminScreen extends StatelessWidget {
  const AdminScreen({super.key});
  @override
  Widget build(BuildContext c) =>
      ListView(padding: const EdgeInsets.all(20), children: [
        Text('Operations workspace',
            style: Theme.of(c).textTheme.headlineMedium),
        const SizedBox(height: 12),
        const Text(
            'Sales, warranty, catalog and inventory administration follows the web collections and role guard.'),
        const SizedBox(height: 20),
        ...[
          'Customers',
          'Orders',
          'Payments',
          'Payment cases',
          'Product units',
          'Warranties',
          'Inventory'
        ].map((x) => Card(
            child: ListTile(
                title: Text(x), trailing: const Icon(Icons.chevron_right))))
      ]);
}

class StateMessage extends StatelessWidget {
  const StateMessage({required this.message, this.onRetry, super.key});
  final String message;
  final VoidCallback? onRetry;
  @override
  Widget build(BuildContext c) =>
      Column(mainAxisSize: MainAxisSize.min, children: [
        Text(message),
        if (onRetry != null)
          TextButton(onPressed: onRetry, child: const Text('Try again'))
      ]);
}

class OrderSummaryScreen extends StatelessWidget {
  const OrderSummaryScreen({super.key});
  @override
  Widget build(BuildContext c) => const StateMessage(
      message:
          'Order details are loaded from the Sales API. Select an order from Order history to inspect its status and payment records.');
}
