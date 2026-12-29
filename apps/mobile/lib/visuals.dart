part of 'main.dart';

Duration motion(BuildContext context) => MediaQuery.disableAnimationsOf(context)
    ? Duration.zero
    : const Duration(milliseconds: 210);

const _ink = Color(0xff17171b);
const _violet = Color(0xff6039d4);
const _space = Color(0xff171538);
const _sun = Color(0xffff8a24);
const _butter = Color(0xffffd4a1);
const _lilac = Color(0xffddd3ff);
const _mint = Color(0xffb6f2de);
const _sky = Color(0xffc9e6ff);
const _paper = Color(0xfff5f5f8);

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
    final colors = Theme.of(context).colorScheme;
    final (tint, icon) = switch (kind) {
      Notice.success => (
        _recoveryColor(colors),
        PhosphorIconsDuotone.checkCircle,
      ),
      Notice.warning => (
        colors.brightness == Brightness.dark
            ? _butter
            : const Color(0xffa2450a),
        PhosphorIconsDuotone.warningCircle,
      ),
      Notice.error => (colors.error, PhosphorIconsDuotone.warningOctagon),
      Notice.info => (colors.primary, PhosphorIconsDuotone.info),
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
            child: Center(
              heightFactor: 1,
              child: Semantics(
                liveRegion: true,
                child: GestureDetector(
                  onVerticalDragEnd: (d) {
                    if ((d.primaryVelocity ?? 0) < 0) dismiss();
                  },
                  child: Material(
                    elevation: 8,
                    shadowColor: colors.brightness == Brightness.light
                        ? const Color(0x55143161)
                        : Colors.black,
                    color: colors.surface,
                    surfaceTintColor: Colors.transparent,
                    borderRadius: BorderRadius.circular(24),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const SizedBox(width: 16),
                        CircleAvatar(
                          radius: 16,
                          backgroundColor: tint.withValues(alpha: .1),
                          child: PhosphorIcon(icon, color: tint, size: 21),
                        ),
                        const SizedBox(width: 8),
                        Flexible(
                          child: Padding(
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            child: Text(
                              text,
                              style: _homeText(15, color: colors.onSurface),
                            ),
                          ),
                        ),
                        IconButton(
                          tooltip: 'Dismiss',
                          onPressed: dismiss,
                          icon: PhosphorIcon(
                            PhosphorIconsBold.x,
                            size: 14,
                            color: colors.onSurfaceVariant,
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
      ),
    );
  }
}

TextStyle _display(double size, {Color? color}) => TextStyle(
  fontFamily: 'Bricolage',
  fontSize: size,
  color: color,
  fontWeight: size >= 24 ? FontWeight.w800 : FontWeight.w700,
  fontVariations: [FontVariation.opticalSize(size.clamp(14, 48))],
  height: 1.12,
  letterSpacing: -size * .012,
);

Color _pageColor(BuildContext context, Color tint) =>
    Theme.of(context).brightness == Brightness.dark
    ? Color.alphaBlend(tint.withValues(alpha: .14), Colors.black)
    : tint;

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
  ),
  (
    label: 'Alerts',
    icon: PhosphorIconsDuotone.siren,
    active: PhosphorIconsFill.siren,
  ),
  (
    label: 'Tasks',
    icon: PhosphorIconsDuotone.listChecks,
    active: PhosphorIconsFill.listChecks,
  ),
  (
    label: 'On duty',
    icon: PhosphorIconsDuotone.shieldCheck,
    active: PhosphorIconsFill.shieldCheck,
  ),
  (
    label: 'Timeline',
    icon: PhosphorIconsDuotone.calendarDots,
    active: PhosphorIconsFill.calendarDots,
  ),
];

class _DockPagePhysics extends PageScrollPhysics {
  const _DockPagePhysics({super.parent});

  @override
  _DockPagePhysics applyTo(ScrollPhysics? ancestor) =>
      _DockPagePhysics(parent: buildParent(ancestor));

  @override
  Simulation? createBallisticSimulation(
    ScrollMetrics position,
    double velocity,
  ) {
    // Slow the spring near the next boundary so a fast fling can't overshoot
    // the page and pull the dock back. Flutter still chooses the snap target.
    if (position is PageMetrics && position.page != null && velocity != 0) {
      final page = position.page!;
      final edge = velocity > 0 ? page.ceil() : page.floor();
      final remaining = (edge - page).abs() * position.viewportDimension;
      final limit = remaining * math.sqrt(spring.stiffness / spring.mass);
      velocity = velocity.clamp(-limit, limit);
    }
    return super.createBallisticSimulation(position, velocity);
  }
}

class _PageTurn extends StatelessWidget {
  const _PageTurn(this.work);
  final _WorkspaceState work;

  @override
  Widget build(BuildContext context) =>
      NotificationListener<ScrollNotification>(
        onNotification: (notice) {
          if (notice.depth != 0 || notice.metrics is! PageMetrics) return false;
          if (notice is ScrollStartNotification && notice.dragDetails != null ||
              notice is ScrollUpdateNotification &&
                  notice.dragDetails != null) {
            work._stopMorph();
          }
          if (notice is ScrollEndNotification) {
            // A new touch can end the old fling between pages. Read the actual
            // resting position after any synchronous jump or interruption.
            scheduleMicrotask(() {
              final pages = work.pages;
              if (!context.mounted ||
                  pages.positions.length != 1 ||
                  pages.position.isScrollingNotifier.value) {
                return;
              }
              final p = work.pagePosition;
              if ((p - p.round()).abs() < .000001) {
                work._commitTab(_dockOrder[p.round()]);
              }
            });
          }
          return false;
        },
        child: AnimatedBuilder(
          animation: work._pageMorph,
          child: PageView.builder(
            controller: work.pages,
            physics: const _DockPagePhysics(parent: ClampingScrollPhysics()),
            pageSnapping: false,
            itemCount: _dockOrder.length,
            itemBuilder: (_, i) => work.workspacePage(_dockOrder[i]),
          ),
          builder: (context, page) {
            final from = work._morphFrom;
            final t = from == null || MediaQuery.disableAnimationsOf(context)
                ? 1.0
                : Curves.easeOutCubic.transform(work._pageMorph.value);
            final direction = from != null && from > work.pagePosition ? -1 : 1;
            return Opacity(
              opacity: .12 + .88 * t,
              child: Transform.translate(
                offset: Offset(direction * 18 * (1 - t), 0),
                child: page,
              ),
            );
          },
        ),
      );
}

class _FlightSky extends StatelessWidget {
  const _FlightSky(this.art, this.child, {this.footer});
  final String art;
  final Widget child;
  final Widget? footer;

  @override
  Widget build(BuildContext context) => Material(
    color: Theme.of(context).brightness == Brightness.light ? _morning : _space,
    borderRadius: const BorderRadius.vertical(bottom: Radius.circular(32)),
    clipBehavior: Clip.antiAlias,
    child: Column(
      children: [
        Stack(
          alignment: Alignment.center,
          children: [
            if (Theme.of(context).brightness == Brightness.dark)
              Positioned.fill(
                child: SvgPicture.asset(
                  'assets/flight-path.svg',
                  fit: BoxFit.fill,
                  excludeFromSemantics: true,
                ),
              )
            else
              const Positioned.fill(
                child: CustomPaint(painter: _WorkspaceSky()),
              ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
              child: Row(
                children: [
                  Expanded(flex: 55, child: child),
                  Expanded(
                    flex: 45,
                    child: TweenAnimationBuilder<double>(
                      tween: Tween(begin: 0, end: 1),
                      duration: motion(context) * 2,
                      curve: Curves.easeOutCubic,
                      builder: (_, t, orbi) => Transform.translate(
                        offset: Offset(
                          -24 * (1 - t),
                          16 * (1 - t) - 6 * math.sin(math.pi * t),
                        ),
                        child: Transform.rotate(
                          angle: -.12 * math.sin(math.pi * t),
                          child: orbi,
                        ),
                      ),
                      child: _art(art, height: 112),
                    ),
                  ),
                ],
              ),
            ),
          ],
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
    final ink = dark ? _ink : Colors.white;
    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 390),
      child: FilledButton.icon(
        onPressed: onTap == null
            ? null
            : () {
                HapticFeedback.selectionClick();
                onTap!();
              },
        style: FilledButton.styleFrom(
          backgroundColor: dark ? Colors.white : _ink,
          foregroundColor: ink,
          disabledForegroundColor: ink,
          disabledBackgroundColor: dark ? Colors.white : _ink,
          minimumSize: const Size(double.infinity, 64),
        ),
        icon: onTap == null
            ? SizedBox.square(
                dimension: 22,
                child: CircularProgressIndicator(color: ink, strokeWidth: 2.5),
              )
            : PhosphorIcon(
                unlock
                    ? PhosphorIconsBold.fingerprint
                    : PhosphorIconsBold.arrowRight,
                size: 26,
              ),
        label: Text(label, style: _display(19, color: ink)),
      ),
    );
  }
}

class _Arrival extends StatelessWidget {
  const _Arrival({
    this.unlock,
    this.name,
    this.prompting = false,
    this.complete = false,
    this.onLaunched,
  });
  final String? name;
  final bool prompting;
  final VoidCallback? unlock;
  final bool complete;
  final VoidCallback? onLaunched;
  @override
  Widget build(BuildContext context) {
    if (unlock == null) {
      return _WorkspaceLaunch(complete: complete, onLaunched: onLaunched);
    }
    final night = Theme.of(context).brightness == Brightness.dark;
    final hour = DateTime.now().hour;
    final greeting = hour < 12
        ? 'Good morning'
        : hour < 18
        ? 'Good afternoon'
        : 'Good evening';
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: (night ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark)
          .copyWith(
            statusBarColor: Colors.transparent,
            systemNavigationBarColor: Colors.transparent,
          ),
      child: Scaffold(
        backgroundColor: night ? Colors.black : _paper,
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const _OrbitailWordmark(),
                  const SizedBox(height: 48),
                  _OrbitScanner(active: prompting),
                  const SizedBox(height: 48),
                  Text(
                    name?.isNotEmpty == true
                        ? '$greeting,\n$name!'
                        : 'Welcome back',
                    style: _display(38),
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
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _Bone extends StatelessWidget {
  const _Bone({this.width, this.height = 12, this.radius = 6});
  final double? width;
  final double height, radius;

  @override
  Widget build(BuildContext context) => Container(
    width: width,
    height: height,
    decoration: BoxDecoration(
      color: Theme.of(context).colorScheme.onSurface.withValues(alpha: .1),
      borderRadius: BorderRadius.circular(radius),
    ),
  );
}

class _Pulse extends StatefulWidget {
  const _Pulse(this.child);
  final Widget child;

  @override
  State<_Pulse> createState() => _PulseState();
}

class _PulseState extends State<_Pulse> with SingleTickerProviderStateMixin {
  late final controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 950),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      if (controller.isAnimating) controller.stop();
    } else if (!controller.isAnimating) {
      controller.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (MediaQuery.disableAnimationsOf(context)) return widget.child;
    return FadeTransition(
      opacity: Tween(
        begin: .48,
        end: 1.0,
      ).animate(CurvedAnimation(parent: controller, curve: Curves.easeInOut)),
      child: widget.child,
    );
  }
}

class _LoadingRows extends StatelessWidget {
  const _LoadingRows();

  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    final dark = c.brightness == Brightness.dark;
    Widget line(double factor, double height) => FractionallySizedBox(
      widthFactor: factor,
      alignment: Alignment.centerLeft,
      child: _Bone(height: height, radius: 5),
    );
    return Semantics(
      label: 'Loading',
      liveRegion: true,
      child: ExcludeSemantics(
        child: _Pulse(
          Column(
            children: [
              for (var i = 0; i < 3; i++)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: c.surface,
                      borderRadius: BorderRadius.circular(20),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withValues(
                            alpha: dark ? .28 : .06,
                          ),
                          blurRadius: 12,
                          offset: const Offset(0, 4),
                        ),
                      ],
                    ),
                    child: Row(
                      children: [
                        const _Bone(width: 44, height: 44, radius: 22),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              line(i == 1 ? .48 : .64, 13),
                              const SizedBox(height: 10),
                              line(.86, 10),
                            ],
                          ),
                        ),
                      ],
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

class _WorkspaceLaunch extends StatefulWidget {
  const _WorkspaceLaunch({this.complete = false, this.onLaunched});
  final bool complete;
  final VoidCallback? onLaunched;

  @override
  State<_WorkspaceLaunch> createState() => _WorkspaceLaunchState();
}

class _WorkspaceLaunchState extends State<_WorkspaceLaunch>
    with TickerProviderStateMixin {
  late final controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 4200),
  );
  late final launch = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1080),
  );
  late final reveal = Tween(begin: 1.0, end: 0.0).animate(
    launch.drive(
      CurveTween(curve: const Interval(.7, 1, curve: Curves.easeInOut)),
    ),
  );
  late final leave = Tween(begin: 1.0, end: 0.0).animate(
    launch.drive(
      CurveTween(curve: const Interval(.12, .52, curve: Curves.easeInOut)),
    ),
  );
  bool _started = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      if (controller.isAnimating) controller.stop();
      controller.value = .32;
    } else if (!controller.isAnimating) {
      controller.repeat();
    }
    if (widget.complete && !_started) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _takeOff());
    }
  }

  @override
  void didUpdateWidget(_WorkspaceLaunch oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.complete && !oldWidget.complete && !_started) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _takeOff());
    }
  }

  void _takeOff() {
    if (!mounted || _started) return;
    _started = true;
    if (MediaQuery.disableAnimationsOf(context)) {
      widget.onLaunched?.call();
      return;
    }
    launch.forward().whenComplete(() {
      if (mounted) widget.onLaunched?.call();
    });
  }

  @override
  void dispose() {
    launch.dispose();
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final c = Theme.of(context).colorScheme;
    final reduced = MediaQuery.disableAnimationsOf(context);
    final sky = dark
        ? const _WorkspaceSky(
            top: Color(0xff0d2040),
            horizon: Color(0xff091325),
            base: Colors.black,
            ink: Color(0xff93caff),
            extent: double.infinity,
          )
        : const _WorkspaceSky(
            top: _morning,
            horizon: Color(0xfff3f9ff),
            base: _paper,
            ink: Color(0xff6293ed),
            extent: double.infinity,
          );
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: (dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark)
          .copyWith(
            statusBarColor: Colors.transparent,
            systemNavigationBarColor: Colors.transparent,
          ),
      child: FadeTransition(
        opacity: reveal,
        child: Scaffold(
          backgroundColor: dark ? Colors.black : _paper,
          body: CustomPaint(
            painter: sky,
            child: SafeArea(
              child: Center(
                child: SingleChildScrollView(
                  clipBehavior: Clip.none,
                  padding: const EdgeInsets.all(24),
                  child: Semantics(
                    label: 'Loading workspace',
                    liveRegion: true,
                    child: ExcludeSemantics(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          FadeTransition(
                            opacity: leave,
                            child: const _OrbitailWordmark(),
                          ),
                          const SizedBox(height: 24),
                          SizedBox(
                            width: 296,
                            height: 224,
                            child: AnimatedBuilder(
                              animation: Listenable.merge([controller, launch]),
                              child: const SizedBox(
                                width: 168,
                                height: 112,
                                child: _Orbi('orbi-pilot'),
                              ),
                              builder: (_, orbi) {
                                final scene = _LaunchScene(
                                  reduced ? .32 : controller.value,
                                  launch.value,
                                  dark ? const Color(0xff9dc0ff) : _blue,
                                  _sun,
                                  dark,
                                );
                                return CustomPaint(
                                  painter: scene,
                                  child: Stack(
                                    alignment: Alignment.center,
                                    clipBehavior: Clip.none,
                                    children: [
                                      for (final (asset, x, y, width) in [
                                        ('duty-planet', -99.0, -65.0, 40.0),
                                        ('alerts-planet', 103.0, 65.0, 32.0),
                                      ])
                                        Transform.translate(
                                          offset: Offset(
                                            x,
                                            y +
                                                math.sin(scene.phase + x) * 5 +
                                                scene.lift * 92,
                                          ),
                                          child: Transform.rotate(
                                            angle:
                                                .12 * math.sin(scene.phase + y),
                                            child: _art(asset, width: width),
                                          ),
                                        ),
                                      Transform.translate(
                                        offset: scene.position,
                                        child: Transform.rotate(
                                          angle: scene.bank,
                                          child: Transform.scale(
                                            scale: scene.scale,
                                            child: IgnorePointer(
                                              ignoring: widget.complete,
                                              child: orbi,
                                            ),
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                );
                              },
                            ),
                          ),
                          const SizedBox(height: 20),
                          FadeTransition(
                            opacity: leave,
                            child: Column(
                              children: [
                                Text(
                                  'Opening workspace…',
                                  textAlign: TextAlign.center,
                                  style: _homeText(24),
                                ),
                                const SizedBox(height: 8),
                                Text(
                                  'Keep IT in orbit.',
                                  style: _homeText(
                                    15,
                                    color: c.onSurfaceVariant,
                                  ),
                                ),
                              ],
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
        ),
      ),
    );
  }
}

class _LaunchScene extends CustomPainter {
  const _LaunchScene(this.t, this.launch, this.ink, this.accent, this.dark);
  final double t, launch;
  final Color ink, accent;
  final bool dark;

  double get phase => 2 * math.pi * t;
  double get windup =>
      Curves.easeInOut.transform((launch / .26).clamp(0.0, 1.0));
  double get climb => ((launch - .24) / .76).clamp(0.0, 1.0);
  double get lift => climb * climb;
  double get scale => 1 + .07 * windup - .54 * lift;
  double get bank =>
      .075 * math.sin(phase) * (1 - windup) -
      .23 * windup -
      .8 * Curves.easeInOut.transform(climb);

  // Start with a small recoil, then bank into a steepening ascent.
  Offset at(double progress) => Offset(
    7 * math.sin(phase) * (1 - progress) -
        16 * windup +
        244 * progress -
        93 * progress * progress,
    8 * math.cos(phase) * (1 - progress) +
        10 * windup -
        128 * progress -
        330 * progress * progress,
  );
  Offset get position => at(lift);

  void _ring(
    Canvas canvas,
    double rx,
    double ry,
    double tilt,
    double phase,
    Color color, {
    bool trail = true,
  }) {
    canvas.save();
    canvas.rotate(tilt);
    final oval = Rect.fromCenter(
      center: Offset.zero,
      width: rx * 2,
      height: ry * 2,
    );
    canvas.drawOval(
      oval,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.5
        ..color = ink.withValues(alpha: dark ? .22 : .18),
    );
    final angle = t * math.pi * 2 - math.pi / 2 + phase;
    if (trail) {
      canvas.drawArc(
        oval,
        angle - .55,
        .55,
        false,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.2
          ..strokeCap = StrokeCap.round
          ..color = color.withValues(alpha: .58),
      );
    }
    final dot = Offset(math.cos(angle) * rx, math.sin(angle) * ry);
    canvas.drawCircle(dot, 11, Paint()..color = color.withValues(alpha: .16));
    canvas.drawCircle(dot, 5, Paint()..color = color);
    canvas.drawCircle(
      dot.translate(-1.5, -1.5),
      1.5,
      Paint()..color = Colors.white.withValues(alpha: .7),
    );
    canvas.restore();
  }

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.translate(size.width / 2, size.height / 2);
    canvas.drawCircle(
      Offset.zero,
      size.width * .24,
      Paint()..color = ink.withValues(alpha: dark ? .08 : .06),
    );
    _ring(canvas, size.width * .45, size.height * .28, -.22, 0, accent);
    _ring(
      canvas,
      size.width * .36,
      size.height * .21,
      .36,
      math.pi,
      dark ? const Color(0xff52dbac) : const Color(0xff1a8f81),
      trail: false,
    );
    if (climb > 0) {
      final paint = Paint()..strokeCap = StrokeCap.round;
      for (var i = 0; i < 28; i++) {
        final birth = i / 28;
        final age = (climb - birth) / .64;
        if (age < 0 || age >= 1) continue;
        final drift = math.sin(i * 13.7);
        final point = at(
          birth * birth,
        ).translate(-60 * (1 - birth) + age * (24 * drift - 20), 39 + 38 * age);
        final radius = (8 + 14 * age + drift * 3) * math.min(1.0, climb * 6);
        final color = Color.lerp(_butter, dark ? _sky : ink, age)!;
        canvas.drawCircle(
          point,
          radius,
          paint..color = color.withValues(alpha: .64 * (1 - age)),
        );
        canvas.drawCircle(
          point.translate(2, -3),
          radius * .63,
          paint..color = Colors.white.withValues(alpha: .76 * (1 - age)),
        );
      }
      for (var i = 0; i < 12; i++) {
        final x = (i.isEven ? -1 : 1) * (58.0 + (i * 37) % 89);
        final y = ((i * 73 + lift * 460) % 286) - 143;
        canvas.drawLine(
          Offset(x, y),
          Offset(x - 18 * lift, y + 58 * lift),
          paint
            ..strokeWidth = 2
            ..color = ink.withValues(alpha: .38 * climb),
        );
      }
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_LaunchScene old) =>
      old.t != t ||
      old.launch != launch ||
      old.ink != ink ||
      old.accent != accent ||
      old.dark != dark;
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
                : const Color(0xff1c4675),
          _ => colors.onSurfaceVariant,
        };
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        PhosphorIcon(
          switch (text) {
            'Completed' ||
            'Done' ||
            'Submitted' ||
            'Recovered' => PhosphorIconsFill.checkCircle,
            'Blocked' || 'Overdue' => PhosphorIconsFill.warningCircle,
            'In Progress' || 'In Review' => PhosphorIconsFill.clock,
            _ => PhosphorIconsFill.circle,
          },
          size: 12,
          color: ink,
        ),
        const SizedBox(width: 4),
        Flexible(
          child: Text(
            text,
            style: TextStyle(
              color: ink,
              fontSize: 13,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
      ],
    );
  }
}
