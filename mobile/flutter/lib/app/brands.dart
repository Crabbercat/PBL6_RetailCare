part of 'app.dart';

const _brandLines = <String, String>{
  'acer': 'Switch from lectures to late-night gaming on one laptop.',
  'acnos': 'Turn the living room into a karaoke stage.',
  'adata': 'Give your next PC build room to multitask.',
  'alpha works': 'Pass the mic and bring every voice into the mix.',
  'amazfit': 'Follow your fitness from morning runs to overnight recovery.',
  'amd': 'Build a PC for high frame rates and heavy workloads.',
  'anker': 'Keep your devices charged between outlets.',
  'apple': 'Start on your phone and pick up where you left off on your Mac.',
  'asus': 'Find a screen for your studio or your gaming setup.',
  'baseus': 'Pack lighter with compact chargers and wireless audio.',
  'bose': 'Tune out the commute and hear the details in your music.',
  'canon': 'Take your photography from the first shot to the final print.',
  'coros': 'Plan your pace for the track, the road or the trail.',
  'cps': 'Find a desktop built for your creative workflow.',
  'dell': 'Set up a workspace for long days at the screen.',
  'dji': 'Frame familiar places from the air.',
  'ecovacs': 'Leave the vacuuming and mopping to a robot.',
  'e-dra': 'Lift your monitor and reclaim desk space.',
  'eufy': 'Keep floors clean on your own schedule.',
  'ezviz': 'Check in on your home while you’re away.',
  'fujifilm': 'Choose between instant prints and interchangeable lenses.',
  'garmin': 'Track the route, the effort and the recovery.',
  'gopro': 'Capture the action from your own point of view.',
  'harman kardon': 'Give your favorite playlist a place in the living room.',
  'hp': 'Move from a digital draft to a printed page.',
  'huawei': 'Stay connected with wearable tech and wireless audio.',
  'iine': 'Find a controller that fits your grip and play style.',
  'imou': 'Keep an eye on the rooms that matter to you.',
  'intel': 'Choose the processor at the heart of your next PC.',
  'jbl': 'Take the party outside with portable sound.',
  'kingston': 'Give your laptop more memory for busy workdays.',
  'lenovo': 'Go from spreadsheets to gaming on the move.',
  'lg': 'Make room for more detail on your desk or in your living room.',
  'logitech': 'Put everyday shortcuts at your fingertips.',
  'marshall': 'Bring the look of a guitar amp to your bookshelf.',
  'msi': 'Gear up for competitive play and creative work.',
  'oppo': 'Keep a portrait camera in your pocket.',
  'paramax': 'Bring the family together for a karaoke duet.',
  'rapoo': 'Cut the cord between you and your game.',
  'realme': 'Find a phone for everyday streaming and gaming.',
  'roborock': 'Let a robot handle the daily sweep and mop.',
  'samsung': 'Explore screens that fit your pocket or fill your wall.',
  'sennheiser': 'Listen for the quieter layers in a familiar track.',
  'sony': 'Capture a scene, watch a film or step into a game.',
  'soundcore': 'Find your soundtrack for the commute or the gym.',
  'transcend': 'Upgrade your memory for smoother multitasking.',
  'vivo': 'Capture everyday moments on a smartphone.',
  'vsp': 'Take a second screen wherever you work.',
  'xiaomi': 'Connect your phone, wearables and home devices.',
};

class BrandsScreen extends ConsumerStatefulWidget {
  const BrandsScreen({super.key});
  @override
  ConsumerState<BrandsScreen> createState() => _BrandsState();
}

class _BrandsState extends ConsumerState<BrandsScreen> {
  String query = '';
  @override
  Widget build(BuildContext context) => ref.watch(catalogProvider).when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (_, __) => StatePanel(
          message: 'Unable to load brands.',
          retry: () => ref.invalidate(catalogProvider)),
      data: (products) {
        final names = <String, String>{}, counts = <String, int>{};
        for (final p in onePerProduct(products)) {
          final name = p.brand?.trim() ?? '';
          if (name.isEmpty) continue;
          final key = name.toLowerCase();
          names[key] = name;
          counts[key] = (counts[key] ?? 0) + 1;
        }
        final keys = names.keys.where((k) => k.contains(query)).toList()
          ..sort();
        return ListView(padding: const EdgeInsets.all(16), children: [
          Text('Brands (${names.length})',
              style: Theme.of(context).textTheme.headlineMedium),
          const SizedBox(height: 16),
          TextField(
              decoration: const InputDecoration(
                  prefixIcon: Icon(Icons.search), hintText: 'Search brands'),
              onChanged: (v) => setState(() => query = v.trim().toLowerCase())),
          const SizedBox(height: 16),
          if (keys.isEmpty) const Text('No brands found.'),
          LayoutBuilder(builder: (c, b) {
            final columns = (b.maxWidth / 330).floor().clamp(1, 3);
            return Wrap(spacing: 12, runSpacing: 12, children: [
              for (final key in keys)
                SizedBox(
                    width: (b.maxWidth - 12 * (columns - 1)) / columns,
                    child: Card(
                        clipBehavior: Clip.antiAlias,
                        child: InkWell(
                            onTap: () => context.push(
                                '/shop?brand=${Uri.encodeComponent(names[key]!)}'),
                            child: Padding(
                                padding: const EdgeInsets.all(16),
                                child: Row(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      CircleAvatar(
                                          backgroundColor: Theme.of(c)
                                              .colorScheme
                                              .primaryContainer,
                                          child: Text(names[key]![0],
                                              style: TextStyle(
                                                  color: Theme.of(c)
                                                      .colorScheme
                                                      .primary,
                                                  fontWeight:
                                                      FontWeight.w800))),
                                      const SizedBox(width: 14),
                                      Expanded(
                                          child: Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.start,
                                              children: [
                                            Text(names[key]!,
                                                style: Theme.of(c)
                                                    .textTheme
                                                    .titleMedium),
                                            if (_brandLines[key] != null)
                                              Padding(
                                                  padding: const EdgeInsets
                                                      .symmetric(vertical: 6),
                                                  child: Text(_brandLines[key]!,
                                                      style: Theme.of(c)
                                                          .textTheme
                                                          .bodyMedium)),
                                            Text(
                                                '${counts[key]} ${counts[key] == 1 ? 'product' : 'products'}',
                                                style: const TextStyle(
                                                    color: AppTheme.primary,
                                                    fontWeight:
                                                        FontWeight.w600))
                                          ])),
                                      const Icon(Icons.north_east, size: 18)
                                    ])))))
            ]);
          })
        ]);
      });
}
