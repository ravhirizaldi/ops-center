part of 'main.dart';

Duration motion(BuildContext context) => MediaQuery.disableAnimationsOf(context)
    ? Duration.zero
    : const Duration(milliseconds: 210);

const _ink = Color(0xff152140);
const _violet = Color(0xff414fad);
const _butter = Color(0xffffd4a1);
const _lilac = Color(0xffddd3ff);
const _mint = Color(0xffb6f2de);
const _sky = Color(0xffc9e6ff);
const _rose = Color(0xffffc6b7);
const _paper = Color(0xfff3f7fd);

enum Notice { success, warning, error, info }

final _notices = Expando<List<(String, Notice)>>();

void notify(BuildContext context, String text, {Notice kind = Notice.warning}) {
  final overlay = Navigator.of(context, rootNavigator: true).overlay!;
  final queue = _notices[overlay] ??= [];
  if (queue.lastOrNull == (text, kind)) return;
  queue.add((text, kind));
  if (queue.length > 1) return;
  late final OverlayEntry entry;
  void next() {
    queue.removeAt(0);
    if (queue.isEmpty) {
      entry.remove();
      entry.dispose();
    } else {
      entry.markNeedsBuild();
    }
  }

  entry = OverlayEntry(
    builder: (c) =>
        _TopNotice(key: ValueKey(queue.first), item: queue.first, close: next),
  );
  overlay.insert(entry);
}

class _TopNotice extends StatefulWidget {
  const _TopNotice({super.key, required this.item, required this.close});
  final (String, Notice) item;
  final VoidCallback close;
  @override
  State<_TopNotice> createState() => _TopNoticeState();
}

class _TopNoticeState extends State<_TopNotice>
    with SingleTickerProviderStateMixin {
  late final slide = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 330),
    reverseDuration: const Duration(milliseconds: 170),
  );
  Timer? timer;
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (timer != null) return;
    if (MediaQuery.disableAnimationsOf(context)) {
      slide.value = 1;
    } else {
      slide.forward();
    }
    timer = Timer(
      Duration(
        seconds: MediaQuery.accessibleNavigationOf(context)
            ? 10
            : widget.item.$2 == Notice.error
            ? 6
            : 3,
      ),
      dismiss,
    );
  }

  void dismiss() {
    if (slide.status == AnimationStatus.reverse) return;
    timer!.cancel();
    if (MediaQuery.disableAnimationsOf(context)) {
      widget.close();
    } else {
      slide.reverse().then((_) {
        if (mounted) widget.close();
      });
    }
  }

  @override
  void dispose() {
    timer?.cancel();
    slide.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final (text, kind) = widget.item;
    final (tint, icon) = switch (kind) {
      Notice.success => (_mint, PhosphorIconsDuotone.checkCircle),
      Notice.warning => (_butter, PhosphorIconsDuotone.warningCircle),
      Notice.error => (_rose, PhosphorIconsDuotone.warningOctagon),
      Notice.info => (_sky, PhosphorIconsDuotone.info),
    };
    return Positioned(
      top: 0,
      left: 12,
      right: 12,
      child: SafeArea(
        bottom: false,
        child: SlideTransition(
          position: Tween(
            begin: const Offset(0, -2),
            end: Offset.zero,
          ).chain(CurveTween(curve: Curves.easeOutBack)).animate(slide),
          child: Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Semantics(
              liveRegion: true,
              child: GestureDetector(
                onVerticalDragEnd: (d) {
                  if ((d.primaryVelocity ?? 0) < 0) dismiss();
                },
                child: Material(
                  elevation: 5,
                  shadowColor: Colors.black38,
                  color: tint,
                  borderRadius: BorderRadius.circular(20),
                  child: Row(
                    children: [
                      const SizedBox(width: 16),
                      PhosphorIcon(icon, color: _ink, size: 26),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(vertical: 16),
                          child: Text(
                            text,
                            style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                              color: _ink,
                            ),
                          ),
                        ),
                      ),
                      IconButton(
                        tooltip: 'Dismiss',
                        onPressed: dismiss,
                        icon: const PhosphorIcon(
                          PhosphorIconsBold.x,
                          size: 16,
                          color: _ink,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

TextStyle _display(double size, {Color? color}) => TextStyle(
  fontFamily: 'Bricolage',
  fontSize: size,
  color: color,
  fontWeight: size >= 32 ? FontWeight.w700 : FontWeight.w600,
  fontVariations: [FontVariation.opticalSize(size.clamp(14, 48))],
  height: 1.16,
  letterSpacing: -size * .018,
);

Color _pageColor(BuildContext context, Color tint) =>
    Theme.of(context).brightness == Brightness.dark
    ? Color.alphaBlend(tint.withValues(alpha: .14), Colors.black)
    : tint;

// The toolbar and the scene share a horizon; only the scene fades into the page.
class _LightField extends StatelessWidget {
  const _LightField(
    this.tint, {
    this.orbits = false,
    this.child,
    this.fade = false,
  });
  final Color tint;
  final bool orbits, fade;
  final Widget? child;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final high = MediaQuery.highContrastOf(context);
    final base = dark ? const Color(0xff090f25) : const Color(0xffeaf2ff);
    final canvas = Theme.of(context).scaffoldBackgroundColor;
    final light = switch (tint) {
      _mint => const Color(0xff32adbe),
      _butter => const Color(0xffbd89cb),
      _rose => const Color(0xffe07184),
      _sky => const Color(0xff4493d9),
      _ => const Color(0xff8564e0),
    };
    return DecoratedBox(
      decoration: BoxDecoration(
        color: base,
        gradient: high
            ? null
            : LinearGradient(
                colors: [
                  base,
                  Color.lerp(base, const Color(0xff536aca), dark ? .13 : .08)!,
                  Color.lerp(base, light, dark ? .26 : .3)!,
                ],
                stops: const [0, .48, 1],
              ),
      ),
      child: DecoratedBox(
        decoration: BoxDecoration(
          gradient: fade || orbits
              ? LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [canvas.withValues(alpha: 0), canvas],
                  stops: const [.12, 1],
                )
              : null,
        ),
        child: orbits && !high
            ? CustomPaint(painter: _OrbitLines(dark, light), child: child)
            : child ?? const SizedBox.expand(),
      ),
    );
  }
}

class _OrbitLines extends CustomPainter {
  const _OrbitLines(this.dark, this.light);
  final bool dark;
  final Color light;
  @override
  void paint(Canvas canvas, Size size) {
    final bounds = Offset.zero & size;
    final w = size.width, h = size.height;
    final glow = Rect.fromCenter(
      center: Offset(w * .81, h * .45),
      width: w * .84,
      height: h * .94,
    );
    canvas.drawRect(
      bounds,
      Paint()
        ..shader = RadialGradient(
          radius: .5,
          colors: [
            light.withValues(alpha: dark ? .54 : .45),
            const Color(0xff6886ff).withValues(alpha: dark ? .22 : .12),
            light.withValues(alpha: 0),
          ],
        ).createShader(glow),
    );
    final paint = Paint();
    for (var i = 0; i < 26; i++) {
      paint.color = Colors.white.withValues(
        alpha: (dark ? .22 : .5) + i % 4 * .1,
      );
      canvas.drawCircle(
        Offset(
          w * (.48 + (i * 37 % 51) / 100),
          h * (.05 + (i * 19 % 79) / 100),
        ),
        i % 5 == 0 ? 1.25 : .62,
        paint,
      );
    }
    paint
      ..style = PaintingStyle.stroke
      ..strokeWidth = .8
      ..shader = LinearGradient(
        colors: [
          Colors.transparent,
          Colors.white.withValues(alpha: dark ? .28 : .9),
          Colors.transparent,
        ],
        stops: const [.25, .81, 1],
      ).createShader(bounds);
    canvas.drawPath(
      Path()
        ..moveTo(0, h * .89)
        ..quadraticBezierTo(w * .65, h * .88, w, h * .1),
      paint,
    );
  }

  @override
  bool shouldRepaint(_OrbitLines oldDelegate) =>
      oldDelegate.dark != dark || oldDelegate.light != light;
}

class _GlassEdge extends CustomPainter {
  const _GlassEdge(this.radius, this.dark);
  final BorderRadius radius;
  final bool dark;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final rim = radius.toRRect(rect).scaleRadii();
    final paint = Paint()..style = PaintingStyle.stroke;
    paint.shader = LinearGradient(
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
      colors: dark
          ? const [
              Color(0x9cf6fbff),
              Color(0x386991f4),
              Color(0x337f9de2),
              Color(0x54bcd6ff),
            ]
          : const [
              Colors.white,
              Color(0xaaffffff),
              Color(0x306b82a4),
              Colors.white,
            ],
      stops: const [0, .32, .7, 1],
    ).createShader(rect);
    canvas.drawRRect(rim.deflate(.5), paint..strokeWidth = 1);
  }

  @override
  bool shouldRepaint(_GlassEdge old) =>
      old.radius != radius || old.dark != dark;
}

class _Glass extends StatelessWidget {
  const _Glass({
    required this.child,
    this.radius = const BorderRadius.all(Radius.circular(24)),
    this.floating = false,
  });
  final Widget child;
  final BorderRadius radius;
  final bool floating;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final dark = colors.brightness == Brightness.dark;
    final solid = MediaQuery.highContrastOf(context);
    final shadow = dark ? Colors.black : _ink;
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: radius,
        boxShadow: [
          if (floating)
            BoxShadow(
              color: shadow.withValues(alpha: dark ? .6 : .18),
              offset: const Offset(0, -4),
              blurRadius: 20,
              blurStyle: BlurStyle.outer,
            ),
          BoxShadow(
            color: shadow.withValues(
              alpha: floating
                  ? .22
                  : dark
                  ? .18
                  : .07,
            ),
            offset: const Offset(0, 4),
            blurRadius: floating ? 8 : 16,
            blurStyle: BlurStyle.outer,
          ),
        ],
      ),
      child: DecoratedBox(
        position: DecorationPosition.foreground,
        decoration: BoxDecoration(
          borderRadius: radius,
          border: floating
              ? Border.all(
                  color: solid
                      ? colors.onSurface
                      : (dark ? Colors.white : _violet).withValues(alpha: .24),
                )
              : null,
        ),
        child: ClipRRect(
          borderRadius: radius,
          child: BackdropFilter(
            enabled: !solid && !MediaQuery.disableAnimationsOf(context),
            filter: ImageFilter.blur(sigmaX: 14, sigmaY: 14),
            child: CustomPaint(
              foregroundPainter: solid ? null : _GlassEdge(radius, dark),
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: solid ? colors.surface : null,
                  gradient: solid
                      ? null
                      : LinearGradient(
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                          colors: switch ((floating, dark)) {
                            (true, true) => const [
                              Color(0xdd263557),
                              Color(0xde0c1733),
                            ],
                            (true, false) => const [
                              Color(0xbadce7ff),
                              Color(0xc8f3f8ff),
                            ],
                            (false, true) => const [
                              Color(0xba273552),
                              Color(0xb8101b36),
                            ],
                            (false, false) => const [
                              Color(0xcaffffff),
                              Color(0x9deaf2ff),
                            ],
                          },
                        ),
                ),
                child: Material(type: MaterialType.transparency, child: child),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

Widget _art(String name, {double? width, double? height}) => SvgPicture.asset(
  'assets/$name.svg',
  width: width,
  height: height,
  excludeFromSemantics: true,
);

const destinations = [
  (
    label: 'Home',
    icon: PhosphorIconsDuotone.houseLine,
    active: PhosphorIconsFill.houseLine,
    tint: _lilac,
  ),
  (
    label: 'Alerts',
    icon: PhosphorIconsDuotone.siren,
    active: PhosphorIconsFill.siren,
    tint: _rose,
  ),
  (
    label: 'Tasks',
    icon: PhosphorIconsDuotone.listChecks,
    active: PhosphorIconsFill.listChecks,
    tint: _butter,
  ),
  (
    label: 'On duty',
    icon: PhosphorIconsDuotone.shieldCheck,
    active: PhosphorIconsFill.shieldCheck,
    tint: _mint,
  ),
  (
    label: 'Schedule',
    icon: PhosphorIconsDuotone.calendarDots,
    active: PhosphorIconsFill.calendarDots,
    tint: _sky,
  ),
];

class _PageTurn extends StatefulWidget {
  const _PageTurn(this.index, this.child);
  final int index;
  final Widget child;

  @override
  State<_PageTurn> createState() => _PageTurnState();
}

class _PageTurnState extends State<_PageTurn>
    with SingleTickerProviderStateMixin {
  late final turn = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 320),
  );
  _PageTurn? previous;

  @override
  void didUpdateWidget(_PageTurn oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.index == oldWidget.index) return;
    if (MediaQuery.disableAnimationsOf(context)) {
      previous = null;
      turn.stop();
      return;
    }
    previous = oldWidget;
    turn.forward(from: 0).whenCompleteOrCancel(() {
      if (mounted && turn.isCompleted) setState(() => previous = null);
    });
  }

  @override
  void dispose() {
    turn.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final old = previous;
    final reduce = MediaQuery.disableAnimationsOf(context);
    final direction = old == null ? 0 : (widget.index - old.index).sign;
    final background = Theme.of(context).scaffoldBackgroundColor;
    return AnimatedBuilder(
      animation: turn,
      builder: (context, _) {
        final t = reduce || old == null
            ? 1.0
            : Curves.easeOutCubic.transform(turn.value);
        return Stack(
          fit: StackFit.expand,
          children: [
            for (final page in [if (old != null && t < 1) old, widget])
              FractionalTranslation(
                key: ValueKey(page.index),
                translation: Offset(
                  direction * (page == widget ? 1 - t : -.14 * t),
                  0,
                ),
                child: IgnorePointer(
                  ignoring: page != widget,
                  child: ExcludeSemantics(
                    excluding: page != widget,
                    child: Material(
                      color: background,
                      clipBehavior: Clip.antiAlias,
                      borderRadius: BorderRadius.horizontal(
                        left: Radius.circular(
                          direction > 0 && page == widget ? 32 * (1 - t) : 0,
                        ),
                        right: Radius.circular(
                          direction < 0 && page == widget ? 32 * (1 - t) : 0,
                        ),
                      ),
                      animationDuration: Duration.zero,
                      child: page.child,
                    ),
                  ),
                ),
              ),
          ],
        );
      },
    );
  }
}

class WorkDock extends StatelessWidget {
  const WorkDock({
    super.key,
    required this.index,
    required this.count,
    required this.select,
  });
  final int index, count;
  final ValueChanged<int> select;
  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return SafeArea(
      top: false,
      minimum: const EdgeInsets.fromLTRB(16, 8, 16, 8),
      child: _Glass(
        floating: true,
        radius: BorderRadius.circular(20),
        child: Padding(
          padding: const EdgeInsets.all(4),
          child: Row(
            children: [
              for (final (i, item) in destinations.indexed)
                Expanded(
                  child: Semantics(
                    button: true,
                    selected: i == index,
                    child: InkWell(
                      onTap: () => select(i),
                      highlightColor: Colors.transparent,
                      child: Container(
                        constraints: const BoxConstraints(minHeight: 48),
                        padding: const EdgeInsets.symmetric(
                          vertical: 4,
                          horizontal: 2,
                        ),
                        decoration: BoxDecoration(
                          color: i == index
                              ? colors.primary.withValues(alpha: .12)
                              : null,
                          borderRadius: BorderRadius.circular(16),
                        ),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            SizedBox(
                              height: 24,
                              child: Center(
                                child: Badge.count(
                                  count: count,
                                  isLabelVisible: i == 1 && count > 0,
                                  child: PhosphorIcon(
                                    i == index ? item.active : item.icon,
                                    size: 22,
                                    color: i == index
                                        ? colors.primary
                                        : colors.onSurfaceVariant,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(height: 2),
                            FittedBox(
                              fit: BoxFit.scaleDown,
                              child: Text(
                                item.label,
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: i == index
                                      ? FontWeight.w600
                                      : FontWeight.w500,
                                  color: i == index
                                      ? colors.primary
                                      : colors.onSurfaceVariant,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _FloatingAdd extends StatefulWidget {
  const _FloatingAdd(this.onPressed);
  final VoidCallback? onPressed;
  static const size = 48.0, inset = 16.0;
  @override
  State<_FloatingAdd> createState() => _FloatingAddState();
}

class _FloatingAddState extends State<_FloatingAdd> {
  Alignment position = Alignment.bottomRight;
  bool dragging = false;

  void snap() => setState(() {
    dragging = false;
    position = Alignment(position.x < 0 ? -1 : 1, position.y);
  });

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.all(_FloatingAdd.inset),
      child: LayoutBuilder(
        builder: (context, bounds) {
          final width = bounds.maxWidth - _FloatingAdd.size;
          final height = bounds.maxHeight - _FloatingAdd.size;
          if (width <= 0 || height <= 0) return const SizedBox.shrink();
          return AnimatedAlign(
            alignment: position,
            duration: dragging ? Duration.zero : motion(context),
            curve: Curves.easeOutCubic,
            child: GestureDetector(
              onPanUpdate: (drag) => setState(() {
                dragging = true;
                position = Alignment(
                  (position.x + 2 * drag.delta.dx / width).clamp(-1, 1),
                  (position.y + 2 * drag.delta.dy / height).clamp(-1, 1),
                );
              }),
              onPanEnd: (_) => snap(),
              onPanCancel: snap,
              child: SizedBox.square(
                dimension: _FloatingAdd.size,
                child: FloatingActionButton(
                  tooltip: 'Add activity or event',
                  onPressed: widget.onPressed,
                  backgroundColor: colors.primary,
                  foregroundColor: colors.onPrimary,
                  shape: const CircleBorder(),
                  elevation: 2,
                  child: const PhosphorIcon(PhosphorIconsBold.plus, size: 26),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _Scene extends StatelessWidget {
  const _Scene(
    this.tint,
    this.art,
    this.child, {
    this.footer,
    this.compact = false,
  });
  final bool compact;
  final Color tint;
  final String art;
  final Widget child;
  final Widget? footer;
  @override
  Widget build(BuildContext context) => _LightField(
    tint,
    orbits: true,
    child: Column(
      children: [
        LayoutBuilder(
          builder: (context, bounds) {
            final tight =
                bounds.maxWidth < 360 ||
                MediaQuery.textScalerOf(context).scale(16) > 19;
            final artWidth = math.min(
              compact ? 128.0 : 184.0,
              bounds.maxWidth *
                  (tight
                      ? .26
                      : compact
                      ? .3
                      : .36),
            );
            return Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 16, 8),
              child: Row(
                children: [
                  Expanded(child: child),
                  const SizedBox(width: 8),
                  ShaderMask(
                    blendMode: BlendMode.srcATop,
                    shaderCallback: (rect) => LinearGradient(
                      begin: Alignment.topRight,
                      end: Alignment.bottomLeft,
                      colors: [
                        Colors.white.withValues(alpha: .08),
                        Colors.transparent,
                        _violet.withValues(alpha: .22),
                      ],
                    ).createShader(rect),
                    child: _art(
                      art,
                      width: artWidth,
                      height: compact ? 88 : 120,
                    ),
                  ),
                ],
              ),
            );
          },
        ),
        ?footer,
      ],
    ),
  );
}

class _EntryPass extends StatelessWidget {
  const _EntryPass(this.label, this.onTap, {this.unlock = false});
  final String label;
  final VoidCallback? onTap;
  final bool unlock;
  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final paper = dark ? _lilac : _violet;
    final ink = dark ? _ink : Colors.white;
    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 390),
      child: FilledButton(
        style: FilledButton.styleFrom(
          backgroundColor: paper,
          foregroundColor: ink,
          disabledBackgroundColor: paper,
          disabledForegroundColor: ink,
          padding: const EdgeInsets.fromLTRB(8, 8, 16, 8),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(24),
          ),
        ),
        onPressed: onTap == null
            ? null
            : () {
                HapticFeedback.selectionClick();
                onTap!();
              },
        child: Row(
          children: [
            Transform.rotate(
              angle: -.12,
              child: Container(
                width: 48,
                height: 48,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: dark ? Colors.white : _mint,
                  borderRadius: BorderRadius.circular(15),
                ),
                child: onTap == null
                    ? const SizedBox.square(
                        dimension: 24,
                        child: CircularProgressIndicator(
                          color: _ink,
                          strokeWidth: 2.5,
                        ),
                      )
                    : PhosphorIcon(
                        unlock
                            ? PhosphorIconsBold.fingerprint
                            : PhosphorIconsDuotone.key,
                        color: _ink,
                        size: 30,
                      ),
              ),
            ),
            const SizedBox(width: 16),
            Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                for (var i = 0; i < 7; i++)
                  Container(
                    width: 2,
                    height: 3,
                    margin: const EdgeInsets.symmetric(vertical: 1.5),
                    color: ink.withValues(alpha: .5),
                  ),
              ],
            ),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                child: Text(
                  label,
                  textAlign: TextAlign.center,
                  style: _display(18, color: ink),
                ),
              ),
            ),
            PhosphorIcon(PhosphorIconsBold.arrowRight, size: 21, color: ink),
          ],
        ),
      ),
    );
  }
}

class _Arrival extends StatelessWidget {
  const _Arrival({this.unlock, this.name, this.prompting = false});
  final String? name;
  final bool prompting;
  final VoidCallback? unlock;
  @override
  Widget build(BuildContext context) {
    final night = Theme.of(context).brightness == Brightness.dark;
    final hour = DateTime.now().hour;
    final (scene, greeting, tint) = switch (hour) {
      >= 5 && < 11 => ('morning', 'Good morning', _butter),
      >= 11 && < 18 => (
        'day',
        hour < 12 ? 'Good morning' : 'Good afternoon',
        _sky,
      ),
      _ => ('night', 'Good evening', _lilac),
    };
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: (night ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark)
          .copyWith(
            statusBarColor: Colors.transparent,
            systemNavigationBarColor: Colors.transparent,
          ),
      child: Scaffold(
        backgroundColor: night
            ? Colors.black
            : unlock == null
            ? _paper
            : Color.lerp(_paper, tint, .45),
        body: _LightField(
          tint,
          orbits: true,
          child: SafeArea(
            child: Center(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const _OrbitailWordmark(),
                    const SizedBox(height: 32),
                    TweenAnimationBuilder<double>(
                      tween: Tween(begin: 0, end: 1),
                      duration: MediaQuery.disableAnimationsOf(context)
                          ? Duration.zero
                          : const Duration(milliseconds: 540),
                      curve: Curves.easeOutCubic,
                      builder: (_, v, cat) => Transform.translate(
                        offset: Offset(120 * (v - 1), 0),
                        child: cat,
                      ),
                      child: _art(
                        unlock == null ? 'orbi-pilot' : 'welcome-$scene',
                        width: 316,
                      ),
                    ),
                    const SizedBox(height: 32),
                    if (unlock == null) ...[
                      const Text('Opening workspace…'),
                      const SizedBox(height: 16),
                      if (!MediaQuery.disableAnimationsOf(context))
                        const SizedBox(
                          width: 144,
                          child: LinearProgressIndicator(minHeight: 3),
                        ),
                    ] else ...[
                      Text(
                        name?.isNotEmpty == true
                            ? '$greeting,\n$name!'
                            : 'Welcome back',
                        style: _display(32),
                        textAlign: TextAlign.center,
                      ),
                      const SizedBox(height: 8),
                      Text(
                        'Use your fingerprint or screen lock',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          color: Theme.of(context).colorScheme.onSurfaceVariant,
                        ),
                      ),
                      const SizedBox(height: 32),
                      _EntryPass(
                        prompting ? 'Verifying…' : 'Unlock workspace',
                        prompting ? null : unlock,
                        unlock: true,
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _LoadingRows extends StatelessWidget {
  const _LoadingRows();
  @override
  Widget build(BuildContext context) => Semantics(
    label: 'Loading',
    liveRegion: true,
    child: ExcludeSemantics(
      child: Column(
        children: [
          if (!MediaQuery.disableAnimationsOf(context))
            const LinearProgressIndicator(minHeight: 2),
          for (final width in [.68, .84, .52])
            ListTile(
              leading: const PhosphorIcon(PhosphorIconsDuotone.notebook),
              title: FractionallySizedBox(
                widthFactor: width,
                alignment: Alignment.centerLeft,
                child: Divider(thickness: 10, radius: BorderRadius.circular(5)),
              ),
              subtitle: const Divider(thickness: 2),
            ),
        ],
      ),
    ),
  );
}

class StatusTag extends StatelessWidget {
  const StatusTag(this.text, {super.key, this.color});
  final String text;
  final Color? color;
  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final ink =
        color ??
        switch (text) {
          'Blocked' || 'Overdue' => colors.error,
          'Done' ||
          'Completed' ||
          'Submitted' ||
          'On duty' ||
          'Connected' ||
          'Recovered' => _recoveryColor(colors),
          'In Progress' || 'In Review' =>
            colors.brightness == Brightness.dark
                ? const Color(0xff95cfff)
                : const Color(0xff255a8b),
          _ => colors.onSurfaceVariant,
        };
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 7,
          height: 7,
          decoration: BoxDecoration(color: ink, shape: BoxShape.circle),
        ),
        const SizedBox(width: 8),
        Flexible(
          child: Text(
            text,
            style: TextStyle(
              color: ink,
              fontSize: 12,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
      ],
    );
  }
}
