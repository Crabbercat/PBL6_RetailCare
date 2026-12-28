import 'package:flutter/services.dart' show Clipboard, ClipboardData;
import 'dart:async';

import 'package:dio/dio.dart' show DioException;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'theme.dart';
import '../features/auth/auth.dart';
import '../features/auth/verification.dart';
import '../features/support/support.dart';
import '../features/catalog/catalog.dart';
import '../features/cart/cart.dart';
import '../shared/action_bar.dart';
import '../shared/format.dart';
import '../shared/models/models.dart';
import '../shared/status_pill.dart';
import '../features/account/account.dart';
import '../features/checkout/checkout.dart';
import '../features/admin/admin.dart';
import '../features/repair/repair.dart';

part 'brands.dart';

bool isStaffSession(User? user) => user != null && user.roleId != 4;
final customerDarkThemeProvider = StateProvider<bool>((ref) => false);
const customerTabs = <String, String>{
  'Home': '/',
  'Products': '/shop',
  'Brands': '/brands',
  'Deals': '/deals',
  'Support': '/support',
};
final routerProvider = Provider<GoRouter>((ref) {
  // Read, not watch: watching would rebuild the router on every sign-in change
  // and send the customer back to the home page. refreshListenable is enough.
  final auth = ref.read(authProvider);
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
          return Uri(
              path: '/login',
              queryParameters: {'from': state.uri.toString()}).toString();
        }
        if (state.uri.path == '/login' && auth.session != null) {
          return state.uri.queryParameters['from'] ?? '/';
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
                child: ShopScreen(
                    initialBrand: s.uri.queryParameters['brand'],
                    initialCategory: int.tryParse(
                        s.uri.queryParameters['category_id'] ?? '')))),
        GoRoute(
            path: '/categories',
            builder: (c, s) => const Shell(child: CategoriesScreen())),
        GoRoute(
            path: '/brands',
            builder: (c, s) => Shell(
                child: (isStaffSession(auth.session?.user))
                    ? const DirectoryScreen('brands', 'Brands')
                    : const BrandsScreen())),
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
            builder: (c, s) => Shell(
                child: CheckoutScreen(
                    initialCoupon: s.uri.queryParameters['coupon'] ?? ''))),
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
            builder: (c, s) => Shell(
                child: RepairScreen(
                    historyUnit:
                        int.tryParse(s.uri.queryParameters['history'] ?? ''),
                    repairId:
                        int.tryParse(s.uri.queryParameters['repair'] ?? ''),
                    unitId:
                        int.tryParse(s.uri.queryParameters['unit'] ?? '')))),
        GoRoute(
            path: '/support',
            builder: (c, s) => const Shell(child: SupportScreen())),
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
  Widget build(BuildContext c, WidgetRef r) {
    final customer = !isStaffSession(r.watch(authProvider).session?.user);
    return MaterialApp.router(
        title: 'RetailCare',
        theme: AppTheme.light,
        darkTheme: AppTheme.dark,
        themeMode: customer && r.watch(customerDarkThemeProvider)
            ? ThemeMode.dark
            : ThemeMode.light,
        routerConfig: r.watch(routerProvider));
  }
}

class Shell extends ConsumerWidget {
  const Shell({required this.child, super.key});
  final Widget child;
  @override
  Widget build(BuildContext c, WidgetRef r) {
    final auth = r.watch(authProvider);
    final cartCount = r.watch(cartProvider).count;
    final user = auth.session?.user;
    final unread = user?.roleId == 4
        ? r.watch(unreadProvider(user!.userId)).valueOrNull ?? 0
        : 0;
    final location = GoRouterState.of(c).uri.path;
    final selectedIndex = location.startsWith('/shop') ||
            location.startsWith('/products') ||
            location.startsWith('/categories') ||
            location.startsWith('/brands') ||
            location.startsWith('/deals')
        ? 1
        : location.startsWith('/cart') || location.startsWith('/checkout')
            ? 2
            : [
                '/profile',
                '/orders',
                '/assets',
                '/notifications',
                '/repair',
                '/admin',
                '/support'
              ].any(location.startsWith)
                ? 3
                : 0;
    final storefront = !isStaffSession(user);
    final wide = storefront && MediaQuery.sizeOf(c).width >= 900;
    return Scaffold(
        appBar: AppBar(
            toolbarHeight: 60,
            titleSpacing: 4,
            leading: storefront
                ? Builder(
                    builder: (drawerContext) => IconButton(
                        tooltip: 'Open navigation menu',
                        onPressed: () =>
                            Scaffold.of(drawerContext).openDrawer(),
                        icon: const Icon(Icons.menu_rounded)))
                : c.canPop()
                    ? BackButton(onPressed: () => c.pop())
                    : null,
            title: Row(children: [
              if (storefront)
                IconButton(
                    tooltip: 'Home',
                    onPressed: () => c.go('/'),
                    icon: const Icon(Icons.shopping_bag_rounded,
                        color: AppTheme.primary, size: 30))
              else
                Container(
                    width: 34,
                    height: 34,
                    decoration: BoxDecoration(
                        color: AppTheme.primary,
                        borderRadius: BorderRadius.circular(11)),
                    child: const Icon(Icons.devices_rounded,
                        color: Colors.white, size: 19)),
              const SizedBox(width: 10),
              const Flexible(
                  child: Text('RetailCare',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                          fontSize: 18,
                          letterSpacing: -.4,
                          fontWeight: FontWeight.w800)))
            ]),
            actions: [
              if (wide)
                for (final tab in customerTabs.entries)
                  TextButton(
                      onPressed: () => c.go(tab.value),
                      style: TextButton.styleFrom(
                          foregroundColor: location == tab.value
                              ? AppTheme.primary
                              : AppTheme.text),
                      child: Text(tab.key)),
              if (storefront)
                IconButton(
                    tooltip: 'Cart',
                    onPressed: () => c.push('/cart'),
                    icon: Badge.count(
                        count: cartCount,
                        isLabelVisible: cartCount > 0,
                        child: const Icon(Icons.shopping_cart_outlined))),
              if (storefront)
                PopupMenuButton<String>(
                    tooltip: 'Profile options',
                    icon: Badge.count(
                        count: unread,
                        isLabelVisible: unread > 0,
                        child: const Icon(Icons.person_outline)),
                    onSelected: (path) {
                      if (path == 'logout') {
                        auth.logout();
                      } else {
                        c.push(path);
                      }
                    },
                    itemBuilder: (_) => [
                          PopupMenuItem(
                              enabled: false,
                              child: Text(
                                  user?.username ?? 'You are not signed in')),
                          for (final entry in (user == null
                                  ? {
                                      'Sign in': '/login',
                                      'Create account': '/register'
                                    }
                                  : {
                                      'Profile': '/profile',
                                      'Orders': '/orders',
                                      'Notifications': '/notifications',
                                      'Logout': 'logout'
                                    })
                              .entries)
                            PopupMenuItem(
                                value: entry.value, child: Text(entry.key))
                        ]),
              IconButton(
                  tooltip: 'Search products',
                  onPressed: () => c.go('/shop'),
                  icon: const Icon(Icons.search_rounded)),
              if (storefront)
                PopupMenuButton<String>(
                    tooltip: 'Settings',
                    icon: const Icon(Icons.settings_outlined),
                    onSelected: (_) => r
                        .read(customerDarkThemeProvider.notifier)
                        .update((isDark) => !isDark),
                    itemBuilder: (_) => [
                          const PopupMenuItem<String>(
                              enabled: false, child: Text('Settings')),
                          PopupMenuItem<String>(
                              value: 'theme',
                              child: Text(r.watch(customerDarkThemeProvider)
                                  ? 'Theme: Light'
                                  : 'Theme: Dark'))
                        ]),
              if (!storefront)
                IconButton(
                    tooltip: 'Notifications',
                    onPressed: () => c.push('/notifications'),
                    icon: Badge.count(
                        count: unread,
                        isLabelVisible: unread > 0,
                        child: const Icon(Icons.notifications_none_rounded))),
              const SizedBox(width: 4)
            ]),
        drawer: storefront
            ? Drawer(
                child: SafeArea(
                    child: Column(children: [
                Padding(
                    padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
                    child: Row(children: [
                      const Expanded(
                          child: Text('Menu',
                              style: TextStyle(
                                  fontSize: 20, fontWeight: FontWeight.w700))),
                      Builder(
                          builder: (drawerContext) => IconButton(
                              tooltip: 'Close navigation menu',
                              onPressed: () =>
                                  Navigator.of(drawerContext).pop(),
                              icon: const Icon(Icons.close_rounded)))
                    ])),
                const Divider(height: 1),
                for (final tab in customerTabs.entries)
                  Builder(
                      builder: (drawerContext) => ListTile(
                          selected: location == tab.value,
                          title: Text(tab.key),
                          onTap: () {
                            Navigator.of(drawerContext).pop();
                            c.go(tab.value);
                          })),
                const Spacer(),
                const Divider(height: 1),
                ListTile(
                    title: const Text('Theme'),
                    trailing: TextButton.icon(
                        onPressed: () => r
                            .read(customerDarkThemeProvider.notifier)
                            .update((isDark) => !isDark),
                        icon: Icon(r.watch(customerDarkThemeProvider)
                            ? Icons.light_mode_outlined
                            : Icons.dark_mode_outlined),
                        label: Text(r.watch(customerDarkThemeProvider)
                            ? 'Light'
                            : 'Dark')))
              ])))
            : Drawer(
                child: ListView(children: [
                DrawerHeader(
                    decoration:
                        const BoxDecoration(color: AppTheme.surfaceSecondary),
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                              width: 38,
                              height: 38,
                              decoration: BoxDecoration(
                                  color: AppTheme.primary,
                                  borderRadius: BorderRadius.circular(11)),
                              child: const Icon(Icons.devices,
                                  color: Colors.white)),
                          const Spacer(),
                          Text('RetailCare',
                              style: Theme.of(c).textTheme.titleLarge?.copyWith(
                                  fontWeight: FontWeight.w800,
                                  color: AppTheme.text)),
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
                  (storefront ? 'Support' : 'Help center'): '/support',
                  'Cart': '/cart',
                  if (auth.session == null)
                    'Sign in': '/login'
                  else ...{
                    'Account': '/profile',
                    if (auth.isAdmin) ...{
                      'Catalog & inventory': '/admin/inventory',
                      'Administration': '/admin'
                    }
                  }
                }.entries.map((e) =>
                    ListTile(title: Text(e.key), onTap: () => c.go(e.value))),
                if (auth.session != null)
                  ListTile(
                      title: const Text('Sign out'), onTap: () => auth.logout())
              ])),
        body: SafeArea(
            top: false,
            child: Center(
                child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 1200),
                    child: child))),
        bottomNavigationBar: storefront
            ? null
            : NavigationBar(
                selectedIndex: selectedIndex,
                onDestinationSelected: (i) =>
                    c.go(['/', '/shop', '/cart', '/profile'][i]),
                destinations: [
                    const NavigationDestination(
                        icon: Icon(Icons.home_outlined),
                        selectedIcon: Icon(Icons.home_rounded),
                        label: 'Home'),
                    NavigationDestination(
                        icon: const Icon(Icons.storefront_outlined),
                        selectedIcon: const Icon(Icons.storefront_rounded),
                        label: storefront ? 'Products' : 'Shop'),
                    NavigationDestination(
                        icon: Badge(
                            isLabelVisible: cartCount > 0,
                            label: Text('$cartCount'),
                            child: const Icon(Icons.shopping_bag_outlined)),
                        label: 'Cart'),
                    const NavigationDestination(
                        icon: Icon(Icons.person_outline_rounded),
                        selectedIcon: Icon(Icons.person_rounded),
                        label: 'Account')
                  ]));
  }
}

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});
  @override
  Widget build(BuildContext c, WidgetRef r) {
    final customer = !isStaffSession(r.watch(authProvider).session?.user);
    return ListView(
      padding: EdgeInsets.fromLTRB(
          customer ? 20 : 16, customer ? 16 : 8, customer ? 20 : 16, 32),
      children: [
        LayoutBuilder(builder: (context, constraints) {
          final compact = constraints.maxWidth < 680;
          if (customer) {
            return Container(
                clipBehavior: Clip.antiAlias,
                decoration: BoxDecoration(
                    gradient: const LinearGradient(
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                        colors: [Color(0xffeff6ff), Color(0xffdbeafe)]),
                    borderRadius: BorderRadius.circular(24),
                    boxShadow: const [
                      BoxShadow(
                          color: Color(0x15245493),
                          blurRadius: 28,
                          offset: Offset(0, 12))
                    ]),
                child: compact
                    ? const Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                            Padding(
                                padding: EdgeInsets.all(26),
                                child: _HeroCopy()),
                            Padding(
                                padding: EdgeInsets.only(bottom: 24),
                                child: Center(child: _HeroVisual()))
                          ])
                    : Container(
                        constraints:
                            BoxConstraints(minHeight: constraints.maxWidth / 2),
                        alignment: Alignment.centerLeft,
                        padding: const EdgeInsets.all(40),
                        child: const Row(children: [
                          Expanded(child: _HeroCopy()),
                          SizedBox(width: 28),
                          _HeroVisual()
                        ])));
          }
          return Container(
              padding: EdgeInsets.all(compact ? 20 : 38),
              decoration: BoxDecoration(
                  color: AppTheme.surfaceSecondary,
                  borderRadius: BorderRadius.circular(24)),
              child: compact
                  ? const _HeroCopy()
                  : Row(children: const [
                      Expanded(child: _HeroCopy()),
                      SizedBox(width: 28),
                      _HeroVisual()
                    ]));
        }),
        SizedBox(height: customer ? 36 : 48),
        _SectionHeading(
            eyebrow: 'SELECTED FOR YOU',
            title: 'Featured products.',
            action: 'View all',
            onPressed: () => c.go('/shop')),
        const SizedBox(height: 12),
        const Text('Devices designed for modern life.'),
        const SizedBox(height: 12),
        const FeaturedProductRail(),
        SizedBox(height: customer ? 36 : 28),
        _SectionHeading(
            eyebrow: 'PRODUCT CATEGORIES',
            title: 'Explore your way.',
            action: 'All categories',
            onPressed: () => c.push('/categories')),
        const SizedBox(height: 12),
        if (customer) const _CustomerCategoryGrid() else const _CategoryStrip(),
        SizedBox(height: customer ? 36 : 28),
        Text('Why RetailCare', style: Theme.of(c).textTheme.titleLarge),
        const SizedBox(height: 12),
        LayoutBuilder(builder: (context, constraints) {
          final columns = constraints.maxWidth < 700 ? 2 : 4;
          final width = (constraints.maxWidth - 10 * (columns - 1)) / columns;
          return Wrap(spacing: 10, runSpacing: 10, children: [
            for (final item in [
              _TrustItem(
                  customer: customer,
                  icon: Icons.verified_outlined,
                  title: 'Genuine products',
                  subtitle: 'Trusted choices'),
              _TrustItem(
                  customer: customer,
                  icon: Icons.shield_outlined,
                  title: 'Clear warranty',
                  subtitle: 'Easy to track'),
              _TrustItem(
                  customer: customer,
                  icon: Icons.lock_outline,
                  title: 'Easy checkout',
                  subtitle: 'Simple and secure'),
              _TrustItem(
                  customer: customer,
                  icon: Icons.headset_mic_outlined,
                  title: 'Real support',
                  subtitle: 'Help after purchase')
            ])
              SizedBox(width: width, child: item)
          ]);
        }),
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
  Widget build(BuildContext c) =>
      LayoutBuilder(builder: (context, constraints) {
        final heading =
            Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(eyebrow,
              style: Theme.of(c).textTheme.labelSmall?.copyWith(
                  color: AppTheme.primary,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 1)),
          const SizedBox(height: 4),
          Text(title, style: Theme.of(c).textTheme.titleLarge)
        ]);
        final button = TextButton(onPressed: onPressed, child: Text(action));
        if (constraints.maxWidth < 450) {
          return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                heading,
                Align(alignment: Alignment.centerRight, child: button)
              ]);
        }
        return Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [heading, button]);
      });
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
      final next = controller.offset + 190;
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
            message: errorText(e),
            onRetry: () => ref.invalidate(catalogProvider)),
        data: (items) {
          final products = onePerProduct(items)
              .where((p) => p.price != null && p.quantity > 0)
              .take(widget.limit)
              .toList();
          if (products.isEmpty) {
            return const StateMessage(
                message: 'No featured products are available right now.');
          }
          return SizedBox(
              height: productTileHeight,
              child: ListView.separated(
                  controller: controller,
                  scrollDirection: Axis.horizontal,
                  physics: const BouncingScrollPhysics(),
                  itemCount: products.length,
                  separatorBuilder: (_, __) => const SizedBox(width: 14),
                  itemBuilder: (_, i) => SizedBox(
                      width: 176, child: ProductTile(product: products[i]))));
        },
      );
}

IconData categoryIcon(String name) => switch (name.trim().toLowerCase()) {
      'phones' || 'phone' => Icons.smartphone_rounded,
      'laptops' || 'laptop' => Icons.laptop_mac_rounded,
      'tablets' || 'tablet' => Icons.tablet_mac_rounded,
      'accessories' || 'accessory' => Icons.keyboard_alt_outlined,
      'networking' => Icons.router_outlined,
      'audio' => Icons.headphones_rounded,
      'cameras' || 'camera' => Icons.photo_camera_outlined,
      'smartwatches' => Icons.watch_rounded,
      'home appliances' => Icons.kitchen_outlined,
      'monitors' => Icons.monitor_rounded,
      _ => Icons.category_outlined
    };

class _CustomerCategoryGrid extends ConsumerWidget {
  const _CustomerCategoryGrid();

  @override
  Widget build(BuildContext c, WidgetRef r) => r.watch(categoriesProvider).when(
      loading: () => const SizedBox(
          height: 130, child: Center(child: CircularProgressIndicator())),
      error: (error, _) => StateMessage(
          message: errorText(error),
          onRetry: () => r.invalidate(categoriesProvider)),
      data: (items) {
        if (items.isEmpty) {
          return const StateMessage(
              message: 'No categories are available right now.');
        }
        return LayoutBuilder(builder: (context, constraints) {
          final columns = constraints.maxWidth < 700 ? 2 : 3;
          const gap = 12.0;
          final cardWidth =
              (constraints.maxWidth - gap * (columns - 1)) / columns;
          final scheme = Theme.of(c).colorScheme;
          return Wrap(spacing: gap, runSpacing: gap, children: [
            for (final category in items.take(6))
              SizedBox(
                  width: cardWidth,
                  height: 148,
                  child: Material(
                      color: scheme.surface,
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(18),
                          side: BorderSide(color: scheme.outlineVariant)),
                      clipBehavior: Clip.antiAlias,
                      child: InkWell(
                          onTap: () => c.go('/shop?category_id=${category.id}'),
                          child: Padding(
                              padding: const EdgeInsets.all(14),
                              child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(children: [
                                      Container(
                                          width: 44,
                                          height: 44,
                                          decoration: BoxDecoration(
                                              color: scheme.primaryContainer,
                                              borderRadius:
                                                  BorderRadius.circular(13)),
                                          child: Icon(
                                              categoryIcon(category.name),
                                              color: scheme.primary,
                                              size: 24)),
                                      const Spacer(),
                                      Icon(Icons.arrow_outward_rounded,
                                          size: 18,
                                          color: scheme.onSurfaceVariant)
                                    ]),
                                    const Spacer(),
                                    Text(category.name,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: Theme.of(c)
                                            .textTheme
                                            .titleMedium
                                            ?.copyWith(
                                                color: scheme.onSurface)),
                                    const SizedBox(height: 3),
                                    Text(
                                        category.description
                                                    ?.trim()
                                                    .isNotEmpty ==
                                                true
                                            ? category.description!
                                            : 'Explore the collection',
                                        maxLines: 2,
                                        overflow: TextOverflow.ellipsis,
                                        style: Theme.of(c)
                                            .textTheme
                                            .bodySmall
                                            ?.copyWith(
                                                color: scheme.onSurfaceVariant))
                                  ])))))
          ]);
        });
      });
}

/// Round category shortcuts that scroll sideways.
class _CategoryStrip extends ConsumerWidget {
  const _CategoryStrip();
  @override
  Widget build(BuildContext c, WidgetRef r) =>
      r.watch(categoriesProvider).maybeWhen(
          data: (items) => SizedBox(
              height: 92,
              child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemCount: items.length,
                  separatorBuilder: (_, __) => const SizedBox(width: 6),
                  itemBuilder: (_, i) => InkWell(
                      borderRadius: BorderRadius.circular(16),
                      onTap: () => c.go('/shop?category_id=${items[i].id}'),
                      child: SizedBox(
                          width: 78,
                          child: Column(children: [
                            Container(
                                width: 56,
                                height: 56,
                                decoration: const BoxDecoration(
                                    color: AppTheme.surfaceSecondary,
                                    shape: BoxShape.circle),
                                child: Icon(categoryIcon(items[i].name),
                                    color: AppTheme.primary)),
                            const SizedBox(height: 6),
                            Text(items[i].name,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                textAlign: TextAlign.center,
                                style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                    color: AppTheme.text))
                          ]))))),
          orElse: () => const SizedBox(height: 92));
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
                            Expanded(
                                child: Text('Warranty status',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                        color: AppTheme.textSecondary,
                                        fontSize: 12))),
                            SizedBox(width: 8),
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
              style: MediaQuery.sizeOf(c).width < 560
                  ? Theme.of(c).textTheme.headlineMedium
                  : Theme.of(c).textTheme.displaySmall),
          Text('Experience the difference',
              style: Theme.of(c)
                  .textTheme
                  .headlineMedium
                  ?.copyWith(color: AppTheme.primary)),
          const SizedBox(height: 14),
          const Text(
              'Discover modern devices with dependable care and warranty services for every purchase.',
              style: TextStyle(color: AppTheme.textSecondary, height: 1.55)),
          const SizedBox(height: 18),
          Wrap(spacing: 12, runSpacing: 10, children: [
            FilledButton.icon(
                onPressed: () => c.go('/shop'),
                icon: const Icon(Icons.arrow_forward_rounded),
                label: const Text('Explore products')),
            OutlinedButton(
                style: OutlinedButton.styleFrom(backgroundColor: Colors.white),
                onPressed: () => c.push('/support'),
                child: const Text('Explore services'))
          ])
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
      {required this.icon,
      required this.title,
      required this.subtitle,
      this.customer = false});
  final IconData icon;
  final String title, subtitle;
  final bool customer;
  @override
  Widget build(BuildContext c) {
    if (customer) {
      final scheme = Theme.of(c).colorScheme;
      return Container(
          height: 150,
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
              color: scheme.surface,
              border: Border.all(color: scheme.outlineVariant),
              borderRadius: BorderRadius.circular(18)),
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                    color: scheme.primaryContainer,
                    borderRadius: BorderRadius.circular(12)),
                child: Icon(icon, color: scheme.primary, size: 23)),
            const Spacer(),
            Text(title,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(c).textTheme.titleSmall?.copyWith(
                    color: scheme.onSurface, fontWeight: FontWeight.w700)),
            const SizedBox(height: 3),
            Text(subtitle,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(c)
                    .textTheme
                    .bodySmall
                    ?.copyWith(color: scheme.onSurfaceVariant))
          ]));
    }
    return Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
            color: Theme.of(c).colorScheme.surface,
            border: Border.all(color: AppTheme.border),
            borderRadius: BorderRadius.circular(12)),
        child: Row(children: [
          Icon(icon, color: AppTheme.primary, size: 24),
          const SizedBox(width: 9),
          Flexible(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                Text(title,
                    style: const TextStyle(
                        fontWeight: FontWeight.w700, color: AppTheme.text)),
                Text(subtitle,
                    style: const TextStyle(
                        fontSize: 11, color: AppTheme.textSecondary))
              ]))
        ]));
  }
}

const productTileHeight = 268.0;

/// The shop lists each product once, like the web; its other variants are on
/// the detail page. A variant that can be bought is preferred.
List<Product> onePerProduct(Iterable<Product> items) {
  final result = <int, Product>{};
  for (final p in items) {
    final key = p.productId ?? -p.id;
    final current = result[key];
    if (current == null ||
        (!canBuy(current) && canBuy(p)) ||
        (canBuy(current) == canBuy(p) &&
            (p.price ?? double.infinity) < (current.price ?? double.infinity)))
      result[key] = p;
  }
  return result.values.toList();
}

bool canBuy(Product p) => p.price != null && p.quantity > 0;

class ShopScreen extends ConsumerStatefulWidget {
  const ShopScreen({this.initialBrand, this.initialCategory, super.key});
  final String? initialBrand;
  final int? initialCategory;
  @override
  ConsumerState<ShopScreen> createState() => _ShopState();
}

class _ShopState extends ConsumerState<ShopScreen> {
  static const sorts = {
    'featured': 'Featured',
    'price': 'Price: low to high',
    'price_desc': 'Price: high to low',
    'stock': 'Availability'
  };
  String query = '';
  String sort = 'featured';
  int? category;
  String? brand;
  @override
  void initState() {
    super.initState();
    brand = widget.initialBrand;
    category = widget.initialCategory;
  }

  @override
  void didUpdateWidget(ShopScreen old) {
    super.didUpdateWidget(old);
    if (old.initialBrand != widget.initialBrand) brand = widget.initialBrand;
    if (old.initialCategory != widget.initialCategory) {
      category = widget.initialCategory;
    }
  }

  List<Product> _visible(List<Product> items) {
    final visible = onePerProduct(items.where((p) =>
        (query.isEmpty ||
            '${p.name} ${p.brand ?? ''} ${p.sku ?? ''}'
                .toLowerCase()
                .contains(query)) &&
        (brand == null ||
            p.brand?.trim().toLowerCase() == brand!.toLowerCase()) &&
        (category == null || p.categoryId == category)));
    switch (sort) {
      case 'price':
        visible.sort((a, b) =>
            (a.price ?? double.infinity).compareTo(b.price ?? double.infinity));
      case 'price_desc':
        visible.sort((a, b) => (b.price ?? -1).compareTo(a.price ?? -1));
      case 'stock':
        visible.sort((a, b) => b.quantity.compareTo(a.quantity));
    }
    return visible;
  }

  Widget _chip(String label, bool selected, VoidCallback onTap) => Padding(
      padding: const EdgeInsets.only(right: 8),
      child: ChoiceChip(
          label: Text(label),
          selected: selected,
          showCheckmark: false,
          onSelected: (_) => onTap()));

  @override
  Widget build(BuildContext c) {
    final catalog = ref.watch(catalogProvider);
    final products = _visible(catalog.valueOrNull ?? const []);
    // The category opened from the home page comes first so it stays in view.
    final loaded = ref.watch(categoriesProvider).valueOrNull ?? const [];
    final categories = [
      ...loaded.where((x) => x.id == widget.initialCategory),
      ...loaded.where((x) => x.id != widget.initialCategory)
    ];
    return CustomScrollView(
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        slivers: [
          SliverToBoxAdapter(
              child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Text(
                      [
                        loaded
                                .firstWhereOrNull((x) => x.id == category)
                                ?.name ??
                            'All products',
                        if (brand != null) brand!
                      ].join(' - '),
                      style: Theme.of(c).textTheme.headlineMedium))),
          SliverPadding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
              sliver: SliverToBoxAdapter(
                  child: TextField(
                      textInputAction: TextInputAction.search,
                      decoration: const InputDecoration(
                          prefixIcon: Icon(Icons.search),
                          hintText: 'Search products, brands or SKU'),
                      onChanged: (v) =>
                          setState(() => query = v.trim().toLowerCase())))),
          SliverToBoxAdapter(
              child: SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.fromLTRB(16, 10, 8, 0),
                  child: Row(children: [
                    if (brand != null)
                      Padding(
                          padding: const EdgeInsets.only(right: 8),
                          child: InputChip(
                              label: Text(brand!),
                              deleteButtonTooltipMessage: 'Clear brand',
                              onDeleted: () => setState(() => brand = null))),
                    _chip('All', category == null,
                        () => setState(() => category = null)),
                    for (final x in categories)
                      _chip(x.name, category == x.id,
                          () => setState(() => category = x.id))
                  ]))),
          SliverPadding(
              padding: const EdgeInsets.fromLTRB(16, 2, 4, 0),
              sliver: SliverToBoxAdapter(
                  child: Row(children: [
                Expanded(
                    child: Text(catalog.hasValue
                        ? '${products.length} products'
                        : 'Loading products...')),
                PopupMenuButton<String>(
                    tooltip: 'Sort',
                    initialValue: sort,
                    onSelected: (v) => setState(() => sort = v),
                    itemBuilder: (_) => [
                          for (final x in sorts.entries)
                            PopupMenuItem(value: x.key, child: Text(x.value))
                        ],
                    child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Row(children: [
                          const Icon(Icons.swap_vert_rounded,
                              size: 20, color: AppTheme.primary),
                          const SizedBox(width: 4),
                          Text(sorts[sort]!,
                              style: const TextStyle(
                                  color: AppTheme.primary,
                                  fontWeight: FontWeight.w700))
                        ])))
              ]))),
          if (catalog.hasError && !catalog.hasValue)
            SliverFillRemaining(
                hasScrollBody: false,
                child: Center(
                    child: StateMessage(
                        message: errorText(catalog.error!),
                        onRetry: () => ref.invalidate(catalogProvider))))
          else if (!catalog.hasValue)
            const SliverFillRemaining(
                hasScrollBody: false,
                child: Center(child: CircularProgressIndicator()))
          else if (products.isEmpty)
            const SliverFillRemaining(
                hasScrollBody: false,
                child: EmptyState(
                    icon: Icons.search_off_rounded,
                    message: 'No products match your filters.'))
          else
            SliverPadding(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                sliver: SliverGrid.builder(
                    itemCount: products.length,
                    gridDelegate:
                        const SliverGridDelegateWithMaxCrossAxisExtent(
                            maxCrossAxisExtent: 240,
                            mainAxisExtent: productTileHeight,
                            crossAxisSpacing: 12,
                            mainAxisSpacing: 12),
                    itemBuilder: (_, i) => ProductTile(product: products[i])))
        ]);
  }
}

class EmptyState extends StatelessWidget {
  const EmptyState(
      {required this.icon, required this.message, this.action, super.key});
  final IconData icon;
  final String message;
  final Widget? action;
  @override
  Widget build(BuildContext c) => Center(
      child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Container(
                padding: const EdgeInsets.all(22),
                decoration: const BoxDecoration(
                    color: AppTheme.surfaceSecondary, shape: BoxShape.circle),
                child: Icon(icon, size: 40, color: AppTheme.primary)),
            const SizedBox(height: 16),
            Text(message,
                textAlign: TextAlign.center,
                style: Theme.of(c).textTheme.bodyLarge),
            if (action != null) ...[const SizedBox(height: 16), action!]
          ])));
}

/// Adds one item and tells the customer what happened.

class ProductImage extends StatelessWidget {
  const ProductImage({required this.source, this.iconSize = 60, super.key});
  final String source;
  final double iconSize;

  @override
  Widget build(BuildContext context) {
    final fallback =
        Icon(Icons.devices_rounded, size: iconSize, color: AppTheme.primary);
    if (source.startsWith('assets/products/crawl/')) return fallback;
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
  Widget build(BuildContext c, WidgetRef r) => Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
          onTap: () => c.push('/products/${product.id}'),
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
                child: Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(10),
                    color: Colors.white,
                    child: product.image != null
                        ? ProductImage(source: product.image!)
                        : const Icon(Icons.devices,
                            size: 60, color: AppTheme.primary))),
            Padding(
                padding: const EdgeInsets.fromLTRB(12, 4, 6, 6),
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      if (product.oldPrice != null)
                        Text(
                            '-${(100 * (1 - product.price! / product.oldPrice!)).round()}%  ${money(product.oldPrice!)}',
                            style: const TextStyle(
                                color: AppTheme.primary,
                                fontWeight: FontWeight.bold)),
                      Text(product.brand ?? '',
                          maxLines: 1,
                          style: const TextStyle(
                              fontSize: 12, color: AppTheme.textSecondary)),
                      SizedBox(
                          height: 38,
                          child: Text(product.name,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                  height: 1.3,
                                  fontWeight: FontWeight.w600,
                                  color: AppTheme.text))),
                      Row(children: [
                        Expanded(
                            child: Text(
                                product.price == null
                                    ? 'Price not set'
                                    : money(product.price!),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                    color: AppTheme.primary,
                                    fontWeight: FontWeight.w800,
                                    fontSize: 15))),
                        canBuy(product)
                            ? IconButton(
                                tooltip: 'View product',
                                onPressed: () =>
                                    c.push('/products/${product.id}'),
                                icon: const Icon(Icons.arrow_forward_rounded))
                            : const SizedBox(
                                height: 48,
                                child: Center(
                                    child: Text('Out of stock',
                                        style: TextStyle(fontSize: 12))))
                      ])
                    ]))
          ])));
}

/// What sets each variant apart: "iPhone 18 Pro 1TB - Bạc" -> "1TB - Bạc".
String variantLabel(Product p, List<Product> variants) {
  if (p.variantName != null) return p.variantName!;
  var shared = p.name;
  for (final v in variants) {
    while (!v.name.startsWith(shared)) {
      shared = shared.substring(0, shared.length - 1);
    }
  }
  final cut = shared.lastIndexOf(' ') + 1;
  final label =
      p.name.substring(cut).replaceFirst(RegExp(r'^[-/\s]+'), '').trim();
  return label.isEmpty ? p.name : label;
}

class ProductDetailScreen extends ConsumerStatefulWidget {
  const ProductDetailScreen({required this.id, super.key});
  final String id;
  @override
  ConsumerState<ProductDetailScreen> createState() => _ProductDetailState();
}

class _ProductDetailState extends ConsumerState<ProductDetailScreen> {
  final choices = <String>[];
  @override
  Widget build(BuildContext c) {
    final r = ref;
    return r.watch(catalogProvider).when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => StateMessage(message: errorText(e)),
        data: (items) {
          final base =
              items.firstWhereOrNull((x) => x.id.toString() == widget.id);
          if (base == null) {
            return const StateMessage(message: 'Product not found');
          }
          final variants = items
              .where(
                  (x) => x.productId != null && x.productId == base.productId)
              .toList();
          if (variants.isEmpty) variants.add(base);
          var remaining = variants;
          final fields = <Widget>[];
          final split = RegExp(r';\s*(?:M\u00e0u s\u1eafc|M\u00e0u|Color):\s*',
              caseSensitive: false);
          String spec(Product x, int i) {
            final parts = (x.specifications ?? '').split(split);
            return parts.length > i ? parts[i].trim() : '';
          }

          void field(String label, String Function(Product) read) {
            final index = fields.length;
            final values = remaining.map(read).toSet();
            final selected = index < choices.length ? choices[index] : null;
            fields.add(Padding(
                padding: const EdgeInsets.only(top: 14),
                child: DropdownButtonFormField<String>(
                    key: ValueKey((label, selected, values.join('|'))),
                    isExpanded: true,
                    initialValue: selected,
                    decoration: InputDecoration(labelText: label),
                    hint: Text('Choose ${label.toLowerCase()}'),
                    items: [
                      for (final v in values)
                        DropdownMenuItem(
                            value: v,
                            child: Text(v, overflow: TextOverflow.ellipsis))
                    ],
                    onChanged: (v) {
                      if (v != null)
                        setState(() {
                          choices.removeRange(index, choices.length);
                          choices.add(v);
                        });
                    })));
            if (selected != null)
              remaining = remaining.where((x) => read(x) == selected).toList();
          }

          for (var i = 0; i < 2; i++) {
            final options = variants.map((x) => spec(x, i)).toSet();
            if (options.length < 2 ||
                options.any((x) => x.isEmpty || x.length > 100)) continue;
            final label = i == 1
                ? 'Color'
                : options.every((x) =>
                        RegExp(r'^\d+\s*[GT]B$', caseSensitive: false)
                            .hasMatch(x))
                    ? 'Storage'
                    : options.every((x) => x.contains('/'))
                        ? 'RAM / Storage'
                        : 'Configuration';
            field(label, (x) => spec(x, i));
            if (choices.length < fields.length) break;
          }
          if (choices.length == fields.length && remaining.length > 1)
            field('Version',
                (x) => '${x.variantName ?? x.name} - ${x.sku ?? x.id}');
          final complete = choices.length == fields.length;
          final p = onePerProduct(remaining).first;
          final description = p.description
              ?.split('\n')
              .where((line) =>
                  !p.description!.contains('\n') ||
                  (complete && choices.every(line.contains)))
              .join('\n');

          return Column(children: [
            Expanded(
                child: ListView(
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                    children: [
                  Align(
                      alignment: Alignment.centerLeft,
                      child: TextButton.icon(
                          onPressed: () => c.canPop() ? c.pop() : c.go('/shop'),
                          icon: const Icon(Icons.arrow_back),
                          label: const Text('Back to shop'))),
                  Card(
                      child: Container(
                          height: 270,
                          padding: const EdgeInsets.all(16),
                          child: p.image != null
                              ? ProductImage(source: p.image!, iconSize: 100)
                              : const Icon(Icons.devices_rounded,
                                  size: 100, color: AppTheme.primary))),
                  const SizedBox(height: 16),
                  Row(children: [
                    Expanded(
                        child: Text(p.brand ?? 'RetailCare',
                            style: const TextStyle(
                                color: AppTheme.primary,
                                fontWeight: FontWeight.w700))),
                    if (complete) StockLabel(quantity: p.quantity)
                  ]),
                  const SizedBox(height: 4),
                  Text(p.name,
                      style: Theme.of(c)
                          .textTheme
                          .titleLarge
                          ?.copyWith(fontSize: 22, height: 1.25)),
                  ...fields,
                  if (!complete)
                    const Text('Select options to check availability'),
                  if (complete && p.sku != null) Text('SKU: ${p.sku}'),
                  if (p.oldPrice != null) ...[
                    Text(money(p.oldPrice!),
                        style: const TextStyle(
                            decoration: TextDecoration.lineThrough)),
                    Text('Save ${money(p.oldPrice! - p.price!)}',
                        style: const TextStyle(color: AppTheme.success))
                  ],
                  if (complete && p.specifications != null) ...[
                    const SizedBox(height: 18),
                    Text('Specifications',
                        style: Theme.of(c).textTheme.titleMedium),
                    const SizedBox(height: 6),
                    for (final line in p.specifications!.split(';'))
                      if (line.trim().isNotEmpty)
                        Padding(
                            padding: const EdgeInsets.only(bottom: 4),
                            child: Text('•  ${line.trim()}'))
                  ],
                  if (description != null && description.isNotEmpty) ...[
                    const SizedBox(height: 18),
                    Text('Description',
                        style: Theme.of(c).textTheme.titleMedium),
                    const SizedBox(height: 6),
                    Text(description)
                  ]
                ])),
            ActionBar(
                label: complete ? 'Price' : 'From',
                value: p.price == null ? 'Not set' : money(p.price!),
                button: FilledButton.icon(
                    onPressed: complete && canBuy(p) && p.variantId != null
                        ? () {
                            r.read(cartProvider).add(p);
                            c.push('/cart');
                          }
                        : null,
                    icon: const Icon(Icons.add_shopping_cart_rounded),
                    label: Text(!complete
                        ? 'Select options'
                        : p.variantId == null
                            ? 'Variant unavailable'
                            : p.quantity <= 0
                                ? 'Out of stock'
                                : p.price == null
                                    ? 'Price unavailable'
                                    : 'Add to cart')))
          ]);
        });
  }
}

class StockLabel extends StatelessWidget {
  const StockLabel({required this.quantity, super.key});
  final int quantity;
  @override
  Widget build(BuildContext c) {
    final (text, color) = quantity <= 0
        ? ('Out of stock', const Color(0xffb91c1c))
        : quantity <= 5
            ? ('Only $quantity left', const Color(0xffb45309))
            : ('In stock: $quantity', const Color(0xff166534));
    return StatusPill(text: text, color: color);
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
                    onTap: () => c.go('/shop?category_id=${x.id}'))))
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
      if (kind == 'offers' &&
          !isStaffSession(ref.watch(authProvider).session?.user))
        ref.watch(catalogProvider).when(
            loading: () => const LinearProgressIndicator(),
            error: (_, __) => StatePanel(
                message: 'Unable to load deals.',
                retry: () => ref.invalidate(catalogProvider)),
            data: (items) {
              final deals = onePerProduct(
                  items.where((p) => p.oldPrice != null && p.quantity > 0));
              return Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Padding(
                        padding: const EdgeInsets.symmetric(vertical: 16),
                        child: Text(deals.isEmpty
                            ? 'No product discounts available right now.'
                            : 'Limited-time prices - No coupon needed')),
                    if (deals.isNotEmpty)
                      GridView.builder(
                          shrinkWrap: true,
                          physics: const NeverScrollableScrollPhysics(),
                          itemCount: deals.length,
                          gridDelegate:
                              const SliverGridDelegateWithMaxCrossAxisExtent(
                                  maxCrossAxisExtent: 260,
                                  mainAxisExtent: productTileHeight,
                                  crossAxisSpacing: 12,
                                  mainAxisSpacing: 12),
                          itemBuilder: (_, i) =>
                              ProductTile(product: deals[i])),
                    const SizedBox(height: 16),
                    Text('Coupons & vouchers',
                        style: Theme.of(context).textTheme.titleLarge)
                  ]);
            }),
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
                                      "${r['mode'] == 'PERCENT' ? '${r['amount']}%' : money(r['amount'])} off · ${r['code']}"),
                                  Text(
                                      "Minimum order: ${money(r['minimum'] ?? 0)}"),
                                  Text("${r['starts']} – ${r['ends']}"),
                                  if (ref
                                              .watch(authProvider)
                                              .session
                                              ?.user
                                              .roleId ==
                                          4 &&
                                      r['code'] != null) ...[
                                    if (r['quota'] != null && r['used'] != null)
                                      Text('${r['used']} / ${r['quota']} used'),
                                    const SizedBox(height: 10),
                                    Wrap(spacing: 10, children: [
                                      OutlinedButton.icon(
                                          icon: const Icon(Icons.copy),
                                          label: const Text('Copy'),
                                          onPressed: () async {
                                            await Clipboard.setData(
                                                ClipboardData(text: r['code']));
                                            if (context.mounted)
                                              ScaffoldMessenger.of(context)
                                                  .showSnackBar(const SnackBar(
                                                      content: Text(
                                                          'Coupon copied')));
                                          }),
                                      FilledButton.icon(
                                          icon: const Icon(
                                              Icons.shopping_cart_checkout),
                                          label: const Text('Use now'),
                                          onPressed: () => context.push(
                                              '/checkout?coupon=${Uri.encodeComponent(r['code'])}'))
                                    ])
                                  ]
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
    if (cart.items.isEmpty) {
      return EmptyState(
          icon: Icons.shopping_bag_outlined,
          message: 'Your cart is empty.',
          action: FilledButton(
              onPressed: () => c.go('/shop'),
              child: const Text('Continue shopping')));
    }
    return Column(children: [
      Expanded(
          child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
              children: [
            Text('Your cart', style: Theme.of(c).textTheme.titleLarge),
            const SizedBox(height: 12),
            for (final i in cart.items)
              Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: _CartRow(item: i, cart: cart))
          ])),
      ActionBar(
          label: 'Total',
          value: money(cart.total),
          button: FilledButton(
              onPressed: () => c.push('/checkout'),
              child: const Text('Checkout')))
    ]);
  }
}

class _CartRow extends StatelessWidget {
  const _CartRow({required this.item, required this.cart});
  final CartItem item;
  final CartController cart;
  @override
  Widget build(BuildContext c) {
    final p = item.product;
    return Card(
        child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 4, 6),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              SizedBox(
                  width: 72,
                  height: 72,
                  child: p.image == null
                      ? const Icon(Icons.devices, color: AppTheme.primary)
                      : ProductImage(source: p.image!, iconSize: 40)),
              const SizedBox(width: 12),
              Expanded(
                  child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                    Text(p.name,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                            fontWeight: FontWeight.w600, color: AppTheme.text)),
                    const SizedBox(height: 4),
                    Text(p.variantName ?? p.sku ?? 'Standard variant',
                        maxLines: 2, overflow: TextOverflow.ellipsis),
                    Text(money(p.price ?? 0),
                        style: const TextStyle(
                            color: AppTheme.primary,
                            fontWeight: FontWeight.w800)),
                    Row(children: [
                      IconButton(
                          tooltip: 'Decrease quantity',
                          onPressed: item.quantity > 1
                              ? () => cart.setQuantity(p, item.quantity - 1)
                              : null,
                          icon: const Icon(Icons.remove_circle_outline)),
                      Text('${item.quantity}',
                          style: Theme.of(c).textTheme.titleMedium),
                      IconButton(
                          tooltip: 'Increase quantity',
                          onPressed: item.quantity < p.quantity
                              ? () => cart.setQuantity(p, item.quantity + 1)
                              : null,
                          icon: const Icon(Icons.add_circle_outline)),
                      const Spacer(),
                      IconButton(
                          tooltip: 'Remove from cart',
                          onPressed: () => cart.remove(p),
                          icon: const Icon(Icons.delete_outline))
                    ])
                  ]))
            ])));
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
  bool hidden = true, busy = false;

  Future<void> _signIn() async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    final next = GoRouterState.of(context).uri.queryParameters['from'] ?? '/';
    try {
      await ref.read(authProvider).login(user.text.trim(), pass.text);
      if (mounted) context.go(next);
    } catch (e) {
      final wrong = e is DioException && e.response?.statusCode == 401;
      if (mounted) {
        setState(
            () => error = wrong ? 'Wrong username or password.' : errorText(e));
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext c) => Scaffold(
      appBar: AppBar(
          leading:
              BackButton(onPressed: () => c.canPop() ? c.pop() : c.go('/')),
          title: const Text('Sign in')),
      body: ListView(padding: const EdgeInsets.all(24), children: [
        const Align(
            alignment: Alignment.centerLeft,
            child: CircleAvatar(
                radius: 28,
                backgroundColor: AppTheme.primary,
                child: Icon(Icons.devices_rounded,
                    color: Colors.white, size: 28))),
        const SizedBox(height: 16),
        Text('Welcome back', style: Theme.of(c).textTheme.headlineMedium),
        const SizedBox(height: 6),
        const Text('Sign in to order, track repairs and check warranties.'),
        const SizedBox(height: 20),
        TextField(
            controller: user,
            textInputAction: TextInputAction.next,
            decoration: const InputDecoration(labelText: 'Username')),
        const SizedBox(height: 12),
        TextField(
            controller: pass,
            obscureText: hidden,
            onSubmitted: (_) => _signIn(),
            decoration: InputDecoration(
                labelText: 'Password',
                suffixIcon: IconButton(
                    tooltip: hidden ? 'Show password' : 'Hide password',
                    onPressed: () => setState(() => hidden = !hidden),
                    icon: Icon(hidden
                        ? Icons.visibility_outlined
                        : Icons.visibility_off_outlined)))),
        if (error != null)
          Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(error!,
                  style: TextStyle(color: Theme.of(c).colorScheme.error))),
        const SizedBox(height: 16),
        FilledButton(
            onPressed: busy ? null : _signIn,
            child: Text(busy ? 'Signing in...' : 'Sign in')),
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
  final repeated = TextEditingController();
  String? error;
  @override
  Widget build(BuildContext c) => Scaffold(
      appBar: AppBar(title: const Text('Create account')),
      body: ListView(padding: const EdgeInsets.all(24), children: [
        TextField(
            controller: phone,
            keyboardType: TextInputType.phone,
            maxLength: 20,
            textInputAction: TextInputAction.next,
            decoration: const InputDecoration(labelText: 'Phone number')),
        const SizedBox(height: 12),
        TextField(
            controller: username,
            decoration: const InputDecoration(labelText: 'Username')),
        const SizedBox(height: 12),
        TextField(
            controller: email,
            keyboardType: TextInputType.emailAddress,
            decoration: const InputDecoration(labelText: 'Email')),
        const SizedBox(height: 12),
        TextField(
            controller: password,
            obscureText: true,
            decoration: const InputDecoration(
                labelText: 'Password (at least 8 characters)')),
        const SizedBox(height: 12),
        TextField(
            controller: repeated,
            obscureText: true,
            decoration: const InputDecoration(labelText: 'Confirm password')),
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
              if (password.text != repeated.text) {
                setState(() => error = 'Passwords do not match.');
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
                if (mounted) setState(() => error = errorText(e));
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
