import '../features/admin/workflows.dart';
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'theme.dart';
import '../features/auth/auth.dart';
import '../features/auth/verification.dart';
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
            builder: (c, s) =>
                const Shell(child: DirectoryScreen('brands', 'Brands'))),
        GoRoute(
            path: '/deals',
            builder: (c, s) =>
                const Shell(child: DirectoryScreen('offers', 'Deals'))),
        GoRoute(
            path: '/retail',
            builder: (c, s) => const Shell(
                child: DirectoryScreen('stores', 'Retail locations'))),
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
    final location = GoRouterState.of(c).uri.path;
    final selectedIndex = location.startsWith('/shop') ||
            location.startsWith('/products') ||
            location.startsWith('/categories') ||
            location.startsWith('/brands') ||
            location.startsWith('/deals')
        ? 1
        : location.startsWith('/cart') || location.startsWith('/checkout')
            ? 2
            : 0;
    return Scaffold(
        appBar: AppBar(
            toolbarHeight: 68,
            titleSpacing: 18,
            title: Row(children: [
              Container(
                  width: 34,
                  height: 34,
                  decoration: BoxDecoration(
                      color: AppTheme.primary,
                      borderRadius: BorderRadius.circular(11)),
                  child: const Icon(Icons.devices_rounded,
                      color: Colors.white, size: 19)),
              const SizedBox(width: 10),
              const Text('RetailCare',
                  style: TextStyle(
                      fontSize: 18,
                      letterSpacing: -.4,
                      fontWeight: FontWeight.w800))
            ]),
            actions: [
              IconButton(
                  tooltip: 'Cart',
                  onPressed: () => c.push('/cart'),
                  icon: Badge(
                      label: Text('${r.watch(cartProvider).count}'),
                      child: const Icon(Icons.shopping_cart_outlined))),
              IconButton(
                  tooltip: auth.session == null ? 'Sign in' : 'Account',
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
            'Cart': '/cart',
            if (auth.isAdmin) 'Administration': '/admin'
          }.entries.map(
              (e) => ListTile(title: Text(e.key), onTap: () => c.go(e.value))),
          if (auth.session != null)
            for (final tab in [
              'Sessions',
              if ([1, 2, 3].contains(auth.session?.user.roleId)) ...[
                'Cases',
                'Technician'
              ],
              if (auth.isAdmin) ...['Access', 'Purchase orders']
            ])
              ListTile(
                  title: Text(tab),
                  onTap: () => Navigator.of(c).push(
                      MaterialPageRoute(builder: (_) => WorkflowPage(tab)))),
          if (auth.session != null)
            for (final mode in [VerificationMode.email, VerificationMode.phone])
              ListTile(
                  title: Text(mode.title),
                  onTap: () => Navigator.of(c).push(MaterialPageRoute(
                      builder: (_) => VerificationScreen(mode)))),
          if (auth.session != null)
            ListTile(title: const Text('Sign out'), onTap: () => auth.logout())
        ])),
        body: SafeArea(
            top: false,
            child: Center(
                child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 1200),
                    child: child))),
        bottomNavigationBar: NavigationBar(
            selectedIndex: selectedIndex,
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
  Widget build(BuildContext c, WidgetRef r) => ListView(
        padding: const EdgeInsets.fromLTRB(16, 18, 16, 32),
        children: [
          LayoutBuilder(builder: (context, constraints) {
            final compact = constraints.maxWidth < 560;
            return Container(
                padding: EdgeInsets.all(compact ? 24 : 38),
                decoration: BoxDecoration(
                    color: AppTheme.surfaceSecondary,
                    borderRadius: BorderRadius.circular(30)),
                child: compact
                    ? const _HeroCopy()
                    : Row(children: const [
                        Expanded(child: _HeroCopy()),
                        SizedBox(width: 28),
                        _HeroVisual()
                      ]));
          }),
          const SizedBox(height: 28),
          Text('Why RetailCare', style: Theme.of(c).textTheme.titleLarge),
          const SizedBox(height: 12),
          LayoutBuilder(builder: (context, constraints) {
            final services = const [
              _TrustItem(
                  icon: Icons.verified_outlined,
                  title: 'Genuine products',
                  subtitle: 'Trusted choices'),
              _TrustItem(
                  icon: Icons.shield_outlined,
                  title: 'Clear warranty',
                  subtitle: 'Coverage you can track'),
              _TrustItem(
                  icon: Icons.lock_outline,
                  title: 'Easy checkout',
                  subtitle: 'Simple and secure'),
              _TrustItem(
                  icon: Icons.headset_mic_outlined,
                  title: 'Thoughtful support',
                  subtitle: 'Help after purchase')
            ];
            return GridView.count(
                crossAxisCount: constraints.maxWidth < 440 ? 1 : 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                crossAxisSpacing: 12,
                mainAxisSpacing: 12,
                childAspectRatio: constraints.maxWidth < 440 ? 4.2 : 2.4,
                children: services);
          }),
          const SizedBox(height: 32),
          Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('SELECTED FOR YOU',
                  style: Theme.of(c).textTheme.labelSmall?.copyWith(
                      color: AppTheme.primary,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 1)),
              const SizedBox(height: 4),
              Text('Featured products.',
                  style: Theme.of(c).textTheme.titleLarge)
            ]),
            TextButton(
                onPressed: () => c.push('/shop'), child: const Text('View all'))
          ]),
          const SizedBox(height: 4),
          const Text('Devices designed for modern life.',
              style: TextStyle(color: AppTheme.textSecondary)),
          const SizedBox(height: 14),
          const FeaturedProductRail(),
          const SizedBox(height: 36),
          _SectionHeading(
              eyebrow: 'PRODUCT CATEGORIES',
              title: 'Explore your way.',
              action: 'All categories',
              onPressed: () => c.push('/categories')),
          const SizedBox(height: 14),
          const _CategoryGrid(),
          const SizedBox(height: 42),
          LayoutBuilder(builder: (context, constraints) {
            final compact = constraints.maxWidth < 650;
            final copy = const _CareCopy();
            return compact
                ? Column(children: [
                    const _CareVisual(),
                    const SizedBox(height: 26),
                    copy
                  ])
                : const Row(
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: [
                        Expanded(child: _CareVisual()),
                        SizedBox(width: 40),
                        Expanded(child: _CareCopy())
                      ]);
          }),
          const SizedBox(height: 42),
          const _AccountCta(),
          const SizedBox(height: 24),
          const _WarrantyLookup()
        ],
      );
}

class _SectionHeading extends StatelessWidget {
  const _SectionHeading(
      {required this.eyebrow,
      required this.title,
      required this.action,
      required this.onPressed});
  final String eyebrow, title, action;
  final VoidCallback onPressed;
  @override
  Widget build(BuildContext c) => Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(eyebrow,
                style: Theme.of(c).textTheme.labelSmall?.copyWith(
                    color: AppTheme.primary,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 1)),
            const SizedBox(height: 4),
            Text(title, style: Theme.of(c).textTheme.titleLarge)
          ]),
          TextButton(onPressed: onPressed, child: Text(action))
        ],
      );
}

class FeaturedProductRail extends ConsumerStatefulWidget {
  const FeaturedProductRail({this.limit = 8, super.key});
  final int limit;
  @override
  ConsumerState<FeaturedProductRail> createState() =>
      _FeaturedProductRailState();
}

class _FeaturedProductRailState extends ConsumerState<FeaturedProductRail> {
  final controller = ScrollController();
  Timer? timer;

  @override
  void initState() {
    super.initState();
    timer = Timer.periodic(const Duration(seconds: 4), (_) {
      if (!controller.hasClients || controller.position.maxScrollExtent <= 0) {
        return;
      }
      final next = controller.offset + 208;
      controller.animateTo(
          next >= controller.position.maxScrollExtent ? 0 : next,
          duration: const Duration(milliseconds: 650),
          curve: Curves.easeOutCubic);
    });
  }

  @override
  void dispose() {
    timer?.cancel();
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext c) => ref.watch(catalogProvider).when(
        loading: () => const SizedBox(
            height: 300, child: Center(child: CircularProgressIndicator())),
        error: (e, _) => StateMessage(
            message: 'Unable to load featured products: $e',
            onRetry: () => ref.invalidate(catalogProvider)),
        data: (items) {
          final products = items
              .where((p) => p.price != null && p.quantity > 0)
              .take(widget.limit)
              .toList();
          if (products.isEmpty) {
            return const StateMessage(
                message: 'No featured products are available right now.');
          }
          return SizedBox(
              height: 322,
              child: ListView.separated(
                  controller: controller,
                  scrollDirection: Axis.horizontal,
                  physics: const BouncingScrollPhysics(),
                  itemCount: products.length,
                  separatorBuilder: (_, __) => const SizedBox(width: 14),
                  itemBuilder: (_, i) => SizedBox(
                      width: 198, child: ProductTile(product: products[i]))));
        },
      );
}

class _CategoryGrid extends ConsumerWidget {
  const _CategoryGrid();
  @override
  Widget build(BuildContext c, WidgetRef r) => Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
            color: AppTheme.surfaceSecondary,
            borderRadius: BorderRadius.circular(24)),
        child: r.watch(categoriesProvider).when(
            loading: () => const Padding(
                padding: EdgeInsets.all(28),
                child: Center(child: CircularProgressIndicator())),
            error: (e, _) =>
                StateMessage(message: 'Unable to load categories: $e'),
            data: (items) => GridView.builder(
                itemCount: items.take(6).length,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: 2,
                    crossAxisSpacing: 10,
                    mainAxisSpacing: 10,
                    childAspectRatio: 1.35),
                itemBuilder: (_, i) {
                  final item = items[i];
                  return InkWell(
                      borderRadius: BorderRadius.circular(16),
                      onTap: () => c.push('/shop'),
                      child: Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(16)),
                          child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              mainAxisAlignment: MainAxisAlignment.end,
                              children: [
                                const Icon(Icons.arrow_forward_rounded,
                                    color: AppTheme.primary),
                                const Spacer(),
                                Text(item.name,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                        fontWeight: FontWeight.w800)),
                                Text(
                                    item.description ??
                                        'Explore the collection',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                        color: AppTheme.textSecondary,
                                        fontSize: 11))
                              ])));
                })),
      );
}

class _CareVisual extends StatelessWidget {
  const _CareVisual();
  @override
  Widget build(BuildContext c) => Container(
        height: 300,
        decoration: BoxDecoration(
            color: AppTheme.surfaceSecondary,
            borderRadius: BorderRadius.circular(28)),
        child: Center(
            child: Container(
                width: 230,
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(20),
                    boxShadow: const [
                      BoxShadow(
                          color: Color(0x334a79a6),
                          blurRadius: 25,
                          offset: Offset(0, 14))
                    ]),
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text('My devices',
                                style:
                                    TextStyle(color: AppTheme.textSecondary)),
                            Icon(Icons.circle, size: 9, color: AppTheme.success)
                          ]),
                      const SizedBox(height: 28),
                      Text('RetailCare device',
                          style: Theme.of(c).textTheme.titleLarge),
                      const Text('Serial •••• 4K9P',
                          style: TextStyle(
                              color: AppTheme.textSecondary, fontSize: 12)),
                      const SizedBox(height: 18),
                      ClipRRect(
                          borderRadius: BorderRadius.circular(8),
                          child: const LinearProgressIndicator(
                              value: .8, minHeight: 6)),
                      const SizedBox(height: 14),
                      const Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text('Warranty status',
                                style: TextStyle(
                                    color: AppTheme.textSecondary,
                                    fontSize: 12)),
                            Text('Checking',
                                style: TextStyle(fontWeight: FontWeight.w800))
                          ])
                    ]))),
      );
}

class _CareCopy extends StatelessWidget {
  const _CareCopy();
  @override
  Widget build(BuildContext c) =>
      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('RETAILCARE SERVICES',
            style: Theme.of(c).textTheme.labelSmall?.copyWith(
                color: AppTheme.primary,
                fontWeight: FontWeight.w800,
                letterSpacing: 1)),
        const SizedBox(height: 10),
        Text('Warranty made simple.',
            style: Theme.of(c).textTheme.headlineMedium),
        Text('Peace of mind, longer.',
            style: Theme.of(c)
                .textTheme
                .headlineMedium
                ?.copyWith(color: AppTheme.primary)),
        const SizedBox(height: 14),
        const Text(
            'Manage devices, track coverage and request support from your account.',
            style: TextStyle(color: AppTheme.textSecondary, height: 1.55)),
        const SizedBox(height: 16),
        const _CareBullet(text: 'Look up devices by serial number'),
        const _CareBullet(text: 'Track order and repair history'),
        const _CareBullet(text: 'Receive timely support updates'),
        const SizedBox(height: 18),
        OutlinedButton.icon(
            onPressed: () => c.push('/assets'),
            icon: const Icon(Icons.arrow_forward_rounded),
            label: const Text('Manage devices'))
      ]);
}

class _CareBullet extends StatelessWidget {
  const _CareBullet({required this.text});
  final String text;
  @override
  Widget build(BuildContext c) => Padding(
      padding: const EdgeInsets.only(bottom: 9),
      child: Row(children: [
        const Icon(Icons.check_circle, size: 20, color: AppTheme.success),
        const SizedBox(width: 9),
        Flexible(child: Text(text))
      ]));
}

class _AccountCta extends StatelessWidget {
  const _AccountCta();
  @override
  Widget build(BuildContext c) => Container(
        padding: const EdgeInsets.all(24),
        decoration: BoxDecoration(
            color: const Color(0xff111820),
            borderRadius: BorderRadius.circular(24)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('ONE ACCOUNT, EVERY EXPERIENCE',
              style: Theme.of(c).textTheme.labelSmall?.copyWith(
                  color: AppTheme.surfaceSecondary,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 1)),
          const SizedBox(height: 10),
          const Text('Technology feels better\nwhen it is cared for.',
              style: TextStyle(
                  color: Colors.white,
                  fontSize: 26,
                  height: 1.1,
                  fontWeight: FontWeight.w800,
                  letterSpacing: -1)),
          const SizedBox(height: 20),
          Wrap(spacing: 10, runSpacing: 8, children: [
            FilledButton(
                onPressed: () => c.push('/profile'),
                child: const Text('View account')),
            OutlinedButton(
                onPressed: () => c.push('/repair'),
                child: const Text('Get support'))
          ])
        ]),
      );
}

class _WarrantyLookup extends StatelessWidget {
  const _WarrantyLookup();
  @override
  Widget build(BuildContext c) => Container(
        padding: const EdgeInsets.all(22),
        decoration: BoxDecoration(
            color: AppTheme.surfaceSecondary,
            borderRadius: BorderRadius.circular(24)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Icon(Icons.search_rounded, color: AppTheme.primary, size: 28),
          const SizedBox(width: 14),
          Expanded(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                Text('ALREADY OWN A DEVICE?',
                    style: Theme.of(c).textTheme.labelSmall?.copyWith(
                        color: AppTheme.primary,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 1)),
                const SizedBox(height: 5),
                Text('Manage your warranty',
                    style: Theme.of(c).textTheme.titleLarge),
                const SizedBox(height: 5),
                const Text(
                    'Sign in to view devices, orders and support history.',
                    style: TextStyle(color: AppTheme.textSecondary))
              ])),
          IconButton(
              tooltip: 'Open warranty center',
              onPressed: () => c.push('/assets'),
              icon: const Icon(Icons.arrow_forward_rounded))
        ]),
      );
}

class _HeroCopy extends StatelessWidget {
  const _HeroCopy();
  @override
  Widget build(BuildContext c) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('DISCOVER RETAILCARE',
              style: Theme.of(c).textTheme.labelMedium?.copyWith(
                  color: AppTheme.primary,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 1.2)),
          const SizedBox(height: 12),
          Text('Technology at its best',
              style: Theme.of(c).textTheme.displaySmall),
          const SizedBox(height: 14),
          const Text(
              'Discover modern devices with dependable care and warranty services for every purchase.',
              style: TextStyle(color: AppTheme.textSecondary, height: 1.55)),
          const SizedBox(height: 24),
          FilledButton.icon(
              onPressed: () => c.push('/shop'),
              icon: const Icon(Icons.arrow_forward_rounded),
              label: const Text('Explore products'))
        ],
      );
}

class _HeroVisual extends StatelessWidget {
  const _HeroVisual();
  @override
  Widget build(BuildContext c) => Container(
        width: 180,
        height: 210,
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
            color: const Color(0xff142b43),
            borderRadius: BorderRadius.circular(28),
            boxShadow: const [
              BoxShadow(
                  color: Color(0x334a79a6),
                  blurRadius: 28,
                  offset: Offset(8, 14))
            ]),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Align(
              alignment: Alignment.center,
              child:
                  Icon(Icons.devices_rounded, color: Colors.white, size: 58)),
          const Spacer(),
          Text('RETAILCARE',
              style: Theme.of(c).textTheme.labelSmall?.copyWith(
                  color: Colors.white70,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 1.1)),
          const SizedBox(height: 4),
          const Text('Care for every device',
              style:
                  TextStyle(color: Colors.white, fontWeight: FontWeight.w700))
        ]),
      );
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
      LayoutBuilder(builder: (context, constraints) {
        final compact = constraints.maxWidth < 560;
        final sortField = DropdownButtonFormField<String>(
            initialValue: sort,
            decoration: const InputDecoration(labelText: 'Sort'),
            items: const [
              DropdownMenuItem(value: 'featured', child: Text('Featured')),
              DropdownMenuItem(
                  value: 'price', child: Text('Price: low to high')),
              DropdownMenuItem(value: 'stock', child: Text('Availability'))
            ],
            onChanged: (v) => setState(() => sort = v ?? 'featured'));
        final categoryField = Consumer(builder: (context, ref, _) {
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
        });
        return compact
            ? Column(children: [
                sortField,
                const SizedBox(height: 10),
                categoryField
              ])
            : Row(children: [
                Expanded(child: sortField),
                const SizedBox(width: 10),
                Expanded(child: categoryField)
              ]);
      }),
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
            : LayoutBuilder(builder: (context, constraints) {
                final columns = constraints.maxWidth >= 980
                    ? 4
                    : constraints.maxWidth >= 620
                        ? 3
                        : 2;
                final products =
                    limit == null ? visible : visible.take(limit!).toList();
                return GridView.builder(
                    itemCount: products.length,
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: columns,
                        crossAxisSpacing: 14,
                        mainAxisSpacing: 14,
                        childAspectRatio: columns == 2 ? .66 : .72),
                    itemBuilder: (_, index) =>
                        ProductTile(product: products[index]));
              });
      });
}

class ProductImage extends StatelessWidget {
  const ProductImage({required this.source, this.iconSize = 60, super.key});
  final String source;
  final double iconSize;

  @override
  Widget build(BuildContext context) {
    final fallback =
        Icon(Icons.devices_rounded, size: iconSize, color: AppTheme.primary);
    if (source.startsWith('assets/')) {
      return Image.asset(source,
          fit: BoxFit.contain, errorBuilder: (_, __, ___) => fallback);
    }
    return Image.network(source,
        fit: BoxFit.contain, errorBuilder: (_, __, ___) => fallback);
  }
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
                    padding: const EdgeInsets.all(12),
                    color: AppTheme.surfaceSecondary.withValues(alpha: .42),
                    child: product.image != null
                        ? ProductImage(source: product.image!)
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
                  child: ProductImage(source: p.image!, iconSize: 100)),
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

final directoryProvider =
    FutureProvider.autoDispose.family<List, String>((ref, kind) async {
  final api = ref.watch(authProvider).api;
  return (await api.get('/api/v1/sales/directory/$kind')).data as List;
});

class DirectoryScreen extends ConsumerWidget {
  const DirectoryScreen(this.kind, this.title, {super.key});
  final String kind, title;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final listings = ref.watch(directoryProvider(kind));
    return ListView(padding: const EdgeInsets.all(16), children: [
      Text(title, style: Theme.of(context).textTheme.headlineMedium),
      listings.when(
          loading: () => const LinearProgressIndicator(),
          error: (_, stack) => Column(children: [
                StatePanel(
                    message: 'Listings unavailable.',
                    retry: () => ref.invalidate(directoryProvider(kind))),
                if (kind == 'brands')
                  ref.watch(catalogProvider).maybeWhen(
                      data: (items) => Column(children: [
                            for (final name in items
                                .map((p) => p.brand)
                                .whereType<String>()
                                .toSet())
                              brand(context, name)
                          ]),
                      orElse: () => const SizedBox.shrink())
              ]),
          data: (rows) => Column(children: [
                if (rows.isEmpty) const Text('No listings available.'),
                for (final r in rows)
                  Card(
                      child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                if (kind == 'brands')
                                  brand(context, r['name'])
                                else
                                  Text(r['name'],
                                      style: Theme.of(context)
                                          .textTheme
                                          .titleLarge),
                                if (r['description'] != null)
                                  Text(r['description']),
                                if (kind == 'stores')
                                  Text("Opening hours: ${r['hours']}"),
                                if (kind == 'offers') ...[
                                  SelectableText(
                                      "${r['amount']}${r['mode'] == 'PERCENT' ? '%' : ' VND'} off · ${r['code']}"),
                                  Text("Minimum order: ${r['minimum']} VND"),
                                  Text("${r['starts']} – ${r['ends']}")
                                ]
                              ])))
              ]))
    ]);
  }

  Widget brand(BuildContext c, String name) => ListTile(
      title: Text(name),
      trailing: const Icon(Icons.chevron_right),
      onTap: () => c.go('/shop?brand=${Uri.encodeComponent(name)}'));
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
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(
                builder: (_) =>
                    const VerificationScreen(VerificationMode.password))),
            child: const Text('Forgot password?')),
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
  final phone = TextEditingController();
  final email = TextEditingController();
  final password = TextEditingController();
  String? error;
  @override
  Widget build(BuildContext c) => Scaffold(
      appBar: AppBar(title: const Text('Create account')),
      body: ListView(padding: const EdgeInsets.all(24), children: [
        TextField(
            controller: phone,
            keyboardType: TextInputType.phone,
            maxLength: 20,
            decoration: const InputDecoration(labelText: 'Phone number')),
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
              if (phone.text.trim().isEmpty ||
                  username.text.trim().isEmpty ||
                  !email.text.contains('@') ||
                  password.text.length < 8) {
                setState(() => error =
                    'Enter a valid phone, username, email and password of at least 8 characters.');
                return;
              }
              try {
                await ref.read(authProvider).register(
                    username.text.trim(), email.text.trim(), password.text);
                try {
                  await ref
                      .read(authProvider)
                      .api
                      .post('/api/sales/customers', data: {
                    'fullname': username.text.trim(),
                    'phone': phone.text.trim(),
                    'email': email.text.trim(),
                    'address': ''
                  });
                } catch (_) {
                  if (c.mounted) {
                    ScaffoldMessenger.of(c).showSnackBar(const SnackBar(
                        content: Text(
                            'Account created. Complete your contact profile.')));
                    c.go('/profile');
                  }
                  return;
                }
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
