part of 'main.dart';

enum _HomeLayout {
  focus('Focus Stack'),
  progress('Orbit Progress'),
  agenda('Agenda First');

  const _HomeLayout(this.label);
  final String label;
}

const _blue = Color(0xff2357d9);
const _morning = Color(0xffe6f2ff);
const _orange = Color(0xffed571f);
const _teal = Color(0xff00978f);

TextStyle _homeText(double size, {Color? color}) => TextStyle(
  fontFamily: 'Inter',
  fontSize: size,
  height: 1.2,
  letterSpacing: -size * .025,
  fontWeight: size >= 20 ? FontWeight.w600 : FontWeight.w500,
  color: color,
);

String _duration(int minutes) =>
    '${minutes ~/ 60}h ${(minutes % 60).toString().padLeft(2, '0')}m';

List<List<RowData>> activityGroups(Iterable<RowData> rows) {
  final groups = <String, List<RowData>>{};
  for (final row in rows) {
    (groups[row['category'] ?? 'Other'] ??= []).add(row);
  }
  return groups.values.toList();
}

String _journalText(String? text) {
  if (text == null) return '';
  if (!text.startsWith('!md\n')) return text.trim();
  return text
      .substring(4)
      .replaceAllMapped(
        RegExp(r'\[([^\]]+)\]\(https?://[^)\s]+\)', caseSensitive: false),
        (m) => m[1]!,
      )
      .replaceAllMapped(RegExp(r'(\*\*|__|\*|_)(.+?)\1'), (m) => m[2]!)
      .replaceAllMapped(RegExp(r'\\([\\*_`])'), (m) => m[1]!)
      .trim();
}

class _WorkspaceSky extends CustomPainter {
  const _WorkspaceSky({
    this.top = _morning,
    this.horizon = const Color(0xfff3f9ff),
    this.base = _paper,
    this.ink = const Color(0xff6293ed),
    this.twilight = 0,
    this.extent = 184,
  });
  final Color top, horizon, base, ink;
  final double twilight, extent;

  factory _WorkspaceSky.alerts(BuildContext context) {
    final theme = Theme.of(context);
    final base = theme.scaffoldBackgroundColor;
    if (MediaQuery.highContrastOf(context)) {
      return _WorkspaceSky(
        top: base,
        horizon: base,
        base: base,
        ink: Colors.transparent,
      );
    }
    return theme.brightness == Brightness.light
        ? _WorkspaceSky(base: base)
        : _WorkspaceSky(
            top: _space,
            horizon: const Color(0xff091325),
            base: base,
            ink: const Color(0xff93caff),
          );
  }

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final bounds = Offset.zero & Size(w, math.min(extent, size.height));
    canvas.drawRect(
      bounds,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [top, horizon, base],
        ).createShader(bounds),
    );
    if (ink.a == 0) return;
    canvas.save();
    canvas.clipRect(bounds);
    // Both tracks bend together as the morning sky becomes twilight.
    final line = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;
    for (final offset in [0.0, 9.0]) {
      final path = Path()
        ..moveTo(-16, 18 + 8 * twilight + offset)
        ..cubicTo(
          w * .28,
          120 - 43 * twilight + offset,
          w * .73,
          34 + 44 * twilight + offset,
          w + 16,
          8 + 60 * twilight + offset,
        );
      canvas.drawPath(
        path,
        line..color = ink.withValues(alpha: ink.a * (offset == 0 ? .28 : .13)),
      );
    }
    final star = Paint()..color = ink.withValues(alpha: ink.a * .72);
    for (final (x, y, r) in [
      (.06, 63.0, 2.5),
      (.51, 10.0, 3.0),
      (.95, 110.0, 4.0),
      (.18, 107.0, 2.0),
      (.36, 14.0, 2.0),
      (.77, 62.0, 2.5),
      (.97, 12.0, 2.0),
    ]) {
      final cx = w * x - 12 * twilight;
      canvas.drawPath(
        Path()
          ..moveTo(cx, y - r)
          ..lineTo(cx + r * .55, y)
          ..lineTo(cx, y + r)
          ..lineTo(cx - r * .55, y)
          ..close(),
        star,
      );
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_WorkspaceSky old) =>
      top != old.top ||
      horizon != old.horizon ||
      base != old.base ||
      ink != old.ink ||
      twilight != old.twilight ||
      extent != old.extent;
}

class _HeaderPlanet extends StatelessWidget {
  const _HeaderPlanet(this.work, this.tab, this.asset);
  final _WorkspaceState work;
  final int tab;
  final String asset;

  @override
  Widget build(BuildContext context) {
    if (MediaQuery.highContrastOf(context) ||
        MediaQuery.sizeOf(context).width < 320 ||
        (tab == 0 && MediaQuery.textScalerOf(context).scale(26) > 29)) {
      return const SizedBox.shrink();
    }
    final planet = _art(asset, width: 36);
    return Padding(
      padding: const EdgeInsets.only(right: 12),
      child: MediaQuery.disableAnimationsOf(context)
          ? planet
          : TweenAnimationBuilder<double>(
              tween: Tween(
                begin: work.artProgress(work.pagePosition, tab) == 1 ? 0 : 1,
                end: 1,
              ),
              duration: motion(context) * 3,
              curve: Curves.easeOutCubic,
              child: planet,
              builder: (_, entrance, child) => ListenableBuilder(
                listenable: work.pages,
                child: child,
                builder: (_, child) {
                  final away =
                      1 - entrance * work.artProgress(work.pagePosition, tab);
                  return Transform.translate(
                    offset: Offset(
                      24 * away,
                      16 * away - 10 * math.sin(math.pi * away),
                    ),
                    child: Transform.rotate(angle: -.65 * away, child: child),
                  );
                },
              ),
            ),
    );
  }
}

class _OrbitHome extends StatelessWidget {
  const _OrbitHome(this.work, this.day);
  final _WorkspaceState work;
  final DateTime day;

  @override
  Widget build(BuildContext context) {
    final w = work;
    final layout = w.homeLayout;
    final groups = activityGroups(w.activities);
    final shifts = w.shifts.where((r) => onDay(r, day)).toList();
    final week = _JournalWeek(day, w.loading ? null : w.selectDay);
    final header = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (w.loading) const LinearProgressIndicator(minHeight: 2),
        w.orbitHeading(
          'Daily activity',
          pose: layout == _HomeLayout.focus ? 'orbi' : null,
          planet: w.homeSky ? _HeaderPlanet(w, 0, 'date-planet') : null,
        ),
        if (w.invitations.isNotEmpty)
          OutlinedButton(
            onPressed: () => workSheet<void>(
              context,
              'Confirm team work',
              (c) => Column(
                children: [
                  for (final invite in w.invitations)
                    ListTile(
                      title: Text(invite['title']),
                      subtitle: Text('${invite['date']} · ${invite['sender']}'),
                      onTap: () {
                        final task = w.projectTasks
                            .where((t) => t['id'] == invite['task'])
                            .firstOrNull;
                        Navigator.pop(c);
                        if (task == null) {
                          return notify(
                            context,
                            'Refresh to check the current assignment.',
                          );
                        }
                        w.add(task: task, invitation: invite);
                      },
                    ),
                ],
              ),
            ),
            child: Text('Confirm work (${w.invitations.length})'),
          ),
        if (layout == _HomeLayout.focus)
          _DaySummary(w)
        else
          Text(
            '${w.activities.length} ${w.activities.length == 1 ? 'activity' : 'activities'} · ${_duration(w.report['duration'])} logged · ${w.report['status']}',
            style: _homeText(
              14,
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
          ),
        if (layout != _HomeLayout.agenda && groups.isNotEmpty) ...[
          const SizedBox(height: 16),
          if (layout == _HomeLayout.focus)
            _FocusStack(w, groups, key: ValueKey('${w.date}:${groups.length}'))
          else
            _OrbitProgress(w),
        ],
        const SizedBox(height: 12),
      ],
    );
    return RefreshIndicator(
      onRefresh: w.load,
      child: ListView(
        key: ValueKey(layout),
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.only(
          bottom: MediaQuery.paddingOf(context).bottom + 32,
        ),
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: header,
          ),
          for (final item in [
            week,
            ...w.journal(day),
            for (final s in shifts) w.shiftTile(s),
          ])
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: item,
            ),
        ],
      ),
    );
  }
}

extension _MemberPhotos on _WorkspaceState {
  Future<Uint8List?> _loadPortrait(String photo) async {
    final bytes = await native
        .invokeMethod<Uint8List>('image', {'id': photo})
        .catchError((Object _) => null);
    // A completed async Future still shows initials for one frame on remount.
    if (mounted && portraits.containsKey(photo)) {
      portraits[photo] = SynchronousFuture(bytes);
    }
    return bytes;
  }

  Widget face(String id) {
    final photo =
        users.where((u) => u['id'] == id).firstOrNull?['avatar'] as String?;
    return FutureBuilder<Uint8List?>(
      key: ValueKey(photo ?? id),
      future: photo == null
          ? null
          : portraits.putIfAbsent(photo, () => _loadPortrait(photo)),
      builder: (_, snapshot) => CircleAvatar(
        radius: 16,
        backgroundColor: const Color(0xffdce7ff),
        foregroundColor: _ink,
        foregroundImage: snapshot.hasData
            ? ResizeImage(MemoryImage(snapshot.data!), width: 112)
            : null,
        onForegroundImageError: snapshot.hasData ? (_, _) {} : null,
        child: Text(
          name(id).characters.take(1).toString(),
          style: _homeText(13),
        ),
      ),
    );
  }
}

class _Crew extends StatelessWidget {
  const _Crew(this.work, this.people, {this.showSolo = false});
  final _WorkspaceState work;
  final Set<String> people;
  final bool showSolo;

  @override
  Widget build(BuildContext context) {
    final visible = people.take(4).toList();
    if (visible.isEmpty || (!showSolo && visible.length == 1)) {
      return const SizedBox.shrink();
    }
    return Semantics(
      button: true,
      label: 'Members: ${people.map(work.name).join(', ')}',
      child: InkWell(
        borderRadius: BorderRadius.circular(24),
        onTap: () => workSheet<void>(
          context,
          'Members',
          (_) => Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (final id in people)
                ListTile(leading: work.face(id), title: Text(work.name(id))),
            ],
          ),
        ),
        child: ExcludeSemantics(
          child: SizedBox(
            width: math.max(48.0, 36 + 22.0 * (visible.length - 1)),
            height: 48,
            child: Stack(
              alignment: Alignment.centerLeft,
              children: [
                for (final (i, id) in visible.indexed)
                  Positioned(
                    left: 22.0 * i,
                    child: CircleAvatar(
                      radius: 18,
                      backgroundColor: Theme.of(context).colorScheme.surface,
                      child: i == 3 && people.length > 4
                          ? CircleAvatar(
                              radius: 16,
                              backgroundColor: _ink,
                              child: Text(
                                '+${people.length - 3}',
                                style: _homeText(12, color: Colors.white),
                              ),
                            )
                          : work.face(id),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// Keep the same category color across dates, regardless of the order of entries.
const _categoryColors = {
  'Application Development': Color(0xff5146bb),
  'Application Maintenance': Color(0xff7342a1),
  'Troubleshooting': _blue,
  'Network Support': Color(0xff0069a0),
  'Infrastructure Support': Color(0xff305681),
  'Service Desk': Color(0xff904677),
  'Preventive Maintenance': Color(0xff386838),
  'Corrective Maintenance': Color(0xff994233),
  'Deployment': Color(0xff00716c),
  'Installation': Color(0xff246347),
  'Configuration': Color(0xff4152a0),
  'Monitoring': Color(0xff086779),
  'Site Survey': Color(0xff905419),
  'Meeting': Color(0xff9d4163),
  'Documentation': Color(0xff68509c),
  'Technical Coordination': Color(0xff046084),
  'Training': Color(0xff625d21),
  'Internal Administration': Color(0xffb63e10),
  'Other': Color(0xff5b5269),
};

Color _categoryColor(List<RowData> rows) =>
    _categoryColors[rows.first['category'] ?? 'Other'] ??
    const Color(0xff46586f);

Color _entryAccent(ColorScheme colors, RowData row, _Kind kind) {
  final base = switch (kind) {
    _Kind.activity => _categoryColor([row]),
    _Kind.event => _categoryColors[row['type']] ?? _blue,
    _ => kind.color,
  };
  return colors.brightness == Brightness.dark
      ? Color.lerp(base, Colors.white, .47)!
      : base;
}

// A striped edge distinguishes scheduled work from a confirmed log even without color.
class _EntryEdge extends CustomPainter {
  const _EntryEdge(this.color, this.scheduled);
  final Color color;
  final bool scheduled;

  @override
  void paint(Canvas canvas, Size size) {
    final width = scheduled ? 8.0 : 4.0;
    final strip = Rect.fromLTWH(0, 0, width, size.height);
    final paint = Paint()
      ..color = scheduled ? color.withValues(alpha: .16) : color;
    canvas.drawRect(strip, paint);
    if (!scheduled) return;
    canvas.save();
    canvas.clipRect(strip);
    paint
      ..color = color
      ..strokeWidth = 3;
    for (double y = 0; y < size.height + width; y += 8) {
      canvas.drawLine(Offset(0, y), Offset(width, y - width), paint);
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_EntryEdge old) =>
      color != old.color || scheduled != old.scheduled;
}

class _FocusStack extends StatefulWidget {
  const _FocusStack(this.work, this.groups, {super.key});
  final _WorkspaceState work;
  final List<List<RowData>> groups;
  @override
  State<_FocusStack> createState() => _FocusStackState();
}

class _FocusStackState extends State<_FocusStack>
    with SingleTickerProviderStateMixin {
  late final position = AnimationController.unbounded(vsync: this);
  int index = 0;

  @override
  void dispose() {
    position.dispose();
    super.dispose();
  }

  void settle(int target) {
    index = target;
    position.animateTo(
      index.toDouble(),
      duration: motion(context) * 1.5,
      curve: Curves.easeOutCubic,
    );
  }

  @override
  Widget build(BuildContext context) {
    final groups = widget.groups;
    final depth = math.min(2, groups.length - 1);
    final covers = [
      for (final rows in groups) _CategoryCover(widget.work, rows),
    ];
    final colors = Theme.of(context).colorScheme;
    final scale = MediaQuery.textScalerOf(context).scale(16) / 16;
    final reduced = MediaQuery.disableAnimationsOf(context);
    return LayoutBuilder(
      builder: (_, bounds) {
        final width = bounds.maxWidth;
        return Semantics(
          label: 'Activity by category',
          onIncrease: groups.length > 1 ? () => settle(index + 1) : null,
          onDecrease: groups.length > 1 ? () => settle(index - 1) : null,
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onHorizontalDragStart: depth == 0 ? null : (_) => position.stop(),
            onHorizontalDragUpdate: depth == 0
                ? null
                : (d) => position.value -= d.delta.dx / width,
            onHorizontalDragEnd: depth == 0
                ? null
                : (d) {
                    final v = d.primaryVelocity ?? 0;
                    final p = position.value;
                    settle(
                      v < -220
                          ? p.floor() + 1
                          : v > 220
                          ? p.ceil() - 1
                          : p.round(),
                    );
                  },
            onHorizontalDragCancel: depth == 0 ? null : () => settle(index),
            child: AnimatedBuilder(
              animation: position,
              builder: (_, _) {
                final p = position.value;
                final active = p.round();
                final selected = active % groups.length;
                final accent = _categoryColor(groups[selected]);
                return Column(
                  children: [
                    SizedBox(
                      height: 208 + math.max(0.0, scale - 1) * 126,
                      child: Stack(
                        clipBehavior: Clip.none,
                        children: [
                          for (int i = p.ceil() + depth; i >= p.floor(); i--)
                            Positioned.fill(
                              key: ValueKey(i),
                              right: depth * 16.0,
                              child: Transform.translate(
                                offset: Offset(
                                  i < p
                                      ? (i - p) * (width + 32)
                                      : math.min(depth.toDouble(), i - p) * 16,
                                  0,
                                ),
                                child: Transform.scale(
                                  alignment: Alignment.centerRight,
                                  scale: reduced
                                      ? 1
                                      : 1 - math.max(0.0, i - p) * .075,
                                  child: IgnorePointer(
                                    ignoring: i != active,
                                    child: ExcludeSemantics(
                                      excluding: i != active,
                                      child: covers[i % groups.length],
                                    ),
                                  ),
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                    if (groups.length > 1)
                      Padding(
                        padding: const EdgeInsets.only(top: 16),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            if (groups.length > 8)
                              Text(
                                '${selected + 1} / ${groups.length}',
                                style: _homeText(13),
                              )
                            else
                              for (int i = 0; i < groups.length; i++)
                                AnimatedContainer(
                                  duration: motion(context),
                                  margin: const EdgeInsets.symmetric(
                                    horizontal: 3,
                                  ),
                                  width: i == selected ? 22 : 6,
                                  height: 6,
                                  decoration: BoxDecoration(
                                    color: i != selected
                                        ? colors.onSurface.withValues(
                                            alpha: .25,
                                          )
                                        : colors.brightness == Brightness.dark
                                        ? Color.lerp(accent, Colors.white, .45)
                                        : accent,
                                    borderRadius: BorderRadius.circular(6),
                                  ),
                                ),
                          ],
                        ),
                      ),
                  ],
                );
              },
            ),
          ),
        );
      },
    );
  }
}

class _CategoryCover extends StatelessWidget {
  const _CategoryCover(this.work, this.rows);
  final _WorkspaceState work;
  final List<RowData> rows;
  @override
  Widget build(BuildContext context) {
    final String name = rows.first['category'] ?? 'Other';
    final done = rows.where((r) => r['status'] == 'Completed').length;
    final follow = rows.where((r) => r['required'] == true).length;
    final day = DateTime.parse(work.date);
    final minutes = rows.fold<int>(0, (total, row) {
      final (start, end) = timeRange(row, day);
      return total + end - start;
    });
    final bg = _categoryColor(rows);
    final dark = Theme.of(context).brightness == Brightness.dark;
    final radius = BorderRadius.circular(24);
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: radius,
        boxShadow: [
          BoxShadow(
            color: dark ? Colors.black54 : const Color(0x33142546),
            blurRadius: 14,
            offset: const Offset(3, 6),
            spreadRadius: -3,
          ),
          BoxShadow(
            color: Colors.black.withValues(alpha: dark ? .38 : .14),
            blurRadius: 4,
            offset: const Offset(2, 1),
          ),
        ],
      ),
      child: Material(
        color: bg,
        shape: RoundedRectangleBorder(
          borderRadius: radius,
          side: const BorderSide(color: Colors.white24, width: .75),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => workSheet<void>(
            context,
            name,
            (_) => Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                for (final r in rows) _AgendaEntry(work, r, false, day),
              ],
            ),
          ),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        '${rows.length} ${rows.length == 1 ? 'activity' : 'activities'} · ${_duration(minutes)}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: _homeText(14, color: Colors.white),
                      ),
                    ),
                    const SizedBox(
                      height: 48,
                      child: Icon(Icons.arrow_outward, color: Colors.white),
                    ),
                  ],
                ),
                Expanded(
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: Text(
                      name,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: _homeText(25, color: Colors.white),
                    ),
                  ),
                ),
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '$done of ${rows.length} completed',
                            style: _homeText(16, color: Colors.white),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          const SizedBox(height: 4),
                          Text(
                            follow == 0
                                ? 'No follow-up required'
                                : follow == 1
                                ? '1 follow-up'
                                : '$follow follow-ups',
                            style: _homeText(13, color: Colors.white),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ],
                      ),
                    ),
                    SizedBox.square(
                      dimension: 64,
                      child: Stack(
                        alignment: Alignment.center,
                        children: [
                          _Arc(done / rows.length, Colors.white),
                          FittedBox(
                            child: Text(
                              '${(100 * done / rows.length).round()}%',
                              style: _homeText(15, color: Colors.white),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _EmptyDay extends StatelessWidget {
  const _EmptyDay(this.work, this.day);
  final _WorkspaceState work;
  final DateTime day;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final today = DateUtils.isSameDay(day, now());
    final radius = BorderRadius.circular(24);
    final sky = dark
        ? const _WorkspaceSky(
            top: Color(0xff183a78),
            horizon: Color(0xff102650),
            base: Color(0xff0b1832),
            ink: Color(0x66a8cbff),
            extent: double.infinity,
          )
        : const _WorkspaceSky(
            top: Color(0xff1848c0),
            horizon: Color(0xff2357d9),
            base: Color(0xff1a40aa),
            ink: Color(0x55ffffff),
            extent: double.infinity,
          );
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: radius,
        boxShadow: [
          BoxShadow(
            color: dark ? Colors.black54 : const Color(0x40142546),
            blurRadius: 18,
            offset: const Offset(0, 8),
            spreadRadius: -4,
          ),
          BoxShadow(
            color: Colors.black.withValues(alpha: dark ? .38 : .14),
            blurRadius: 4,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Container(
        decoration: BoxDecoration(borderRadius: radius),
        foregroundDecoration: BoxDecoration(
          borderRadius: radius,
          border: Border.all(
            color: Colors.white.withValues(alpha: dark ? .12 : .18),
            width: .75,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: Stack(
          children: [
            Positioned.fill(
              child: IgnorePointer(child: CustomPaint(painter: sky)),
            ),
            Material(
              color: Colors.transparent,
              child: InkWell(
                onTap: work.add,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(20, 16, 12, 16),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 5,
                              ),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: .16),
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  PhosphorIcon(
                                    today
                                        ? PhosphorIconsDuotone.notebook
                                        : PhosphorIconsDuotone.moonStars,
                                    size: 14,
                                    color: Colors.white,
                                  ),
                                  const SizedBox(width: 6),
                                  Flexible(
                                    child: Text(
                                      today
                                          ? 'No activity yet'
                                          : 'Nothing logged',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: _homeText(12, color: Colors.white),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 12),
                            Text(
                              today ? 'Ready when you are.' : 'A quiet day.',
                              style: _homeText(24, color: Colors.white),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              today
                                  ? 'Log an activity to start tracking your work.'
                                  : 'No activities were recorded for this date.',
                              style: _homeText(
                                14,
                                color: Colors.white.withValues(alpha: .82),
                              ).copyWith(height: 1.35),
                            ),
                            const SizedBox(height: 16),
                            FilledButton.icon(
                              style: FilledButton.styleFrom(
                                minimumSize: const Size(48, 44),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 14,
                                ),
                                backgroundColor: Colors.white,
                                foregroundColor: dark
                                    ? const Color(0xff173c91)
                                    : _blue,
                                elevation: 0,
                                textStyle: _homeText(15),
                              ),
                              onPressed: work.add,
                              icon: const PhosphorIcon(
                                PhosphorIconsDuotone.notePencil,
                                size: 18,
                              ),
                              label: const Text('Log activity'),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      SizedBox(
                        width: 100,
                        height: 112,
                        child: _Orbi(today ? 'orbi-wave' : 'orbi-rest'),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Arc extends StatelessWidget {
  const _Arc(this.value, this.color);
  final double value;
  final Color color;
  @override
  Widget build(BuildContext context) => Positioned.fill(
    child: TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: value.clamp(0, 1)),
      duration: motion(context) * 3,
      curve: Curves.easeOutCubic,
      builder: (_, v, _) => CircularProgressIndicator(
        value: v,
        strokeWidth: 6,
        strokeAlign: -1,
        strokeCap: StrokeCap.round,
        color: color,
        backgroundColor: color == Colors.white
            ? Colors.white30
            : Theme.of(context).colorScheme.onSurface.withValues(alpha: .09),
      ),
    ),
  );
}

class _OrbitProgress extends StatelessWidget {
  const _OrbitProgress(this.work);
  final _WorkspaceState work;
  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    final rows = work.activities;
    final metrics = [
      (
        'Completed',
        rows.where((r) => r['status'] == 'Completed').length,
        rows.length,
        _blue,
      ),
      (
        'Open',
        rows
            .where(
              (r) => const [
                'In Progress',
                'Pending',
                'Blocked',
              ].contains(r['status']),
            )
            .length,
        rows.length,
        _orange,
      ),
      (
        'Follow-up',
        rows.where((r) => r['required'] == true).length,
        rows.length,
        _teal,
      ),
    ];
    String value(int i) {
      final (_, n, total, _) = metrics[i];
      return '$n / $total';
    }

    final rings = AspectRatio(
      aspectRatio: 1,
      child: LayoutBuilder(
        builder: (_, b) => Stack(
          alignment: Alignment.center,
          children: [
            for (final (i, metric) in metrics.indexed)
              Positioned.fill(
                child: Padding(
                  padding: EdgeInsets.all(i * b.maxWidth * .078),
                  child: Stack(
                    children: [
                      _Arc(
                        metric.$3 > 0 ? metric.$2 / metric.$3 : 0,
                        metric.$4,
                      ),
                    ],
                  ),
                ),
              ),
            _art(
              metrics.first.$2 == rows.length && metrics.last.$2 == 0
                  ? 'orbi-rest'
                  : 'orbi',
              width: b.maxWidth * .44,
            ),
          ],
        ),
      ),
    );
    final legend = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final (i, m) in metrics.indexed)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Row(
              children: [
                Icon(Icons.circle, color: m.$4, size: 10),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        m.$1,
                        style: _homeText(13, color: c.onSurfaceVariant),
                      ),
                      Text(value(i), style: _homeText(16)),
                    ],
                  ),
                ),
              ],
            ),
          ),
      ],
    );
    return Material(
      color: c.surface,
      elevation: 3,
      shadowColor: const Color(0x24142854),
      borderRadius: BorderRadius.circular(24),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => workSheet<void>(
          context,
          'Day progress',
          (_) => Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (final (i, m) in metrics.indexed)
                ListTile(
                  leading: Icon(Icons.circle, color: m.$4, size: 14),
                  title: Text(m.$1),
                  subtitle: Text(
                    [
                      'Daily activities marked completed',
                      'In progress, pending or blocked',
                      'Activities marked for follow-up, including completed work',
                    ][i],
                  ),
                  trailing: Text(value(i)),
                ),
            ],
          ),
        ),
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: LayoutBuilder(
            builder: (_, b) =>
                b.maxWidth < 270 ||
                    MediaQuery.textScalerOf(context).scale(16) > 21
                ? Column(
                    children: [
                      SizedBox(width: 164, child: rings),
                      legend,
                    ],
                  )
                : Row(
                    children: [
                      Expanded(child: rings),
                      const SizedBox(width: 20),
                      Expanded(child: legend),
                    ],
                  ),
          ),
        ),
      ),
    );
  }
}

class _ActivitySummary extends StatelessWidget {
  const _ActivitySummary(this.work, this.row);
  final _WorkspaceState work;
  final RowData row;

  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    final day = DateTime.parse(row['date'] ?? work.date);
    final (from, to) = timeRange(row, day);
    final range = [
      row['startTime'],
      row['endTime'],
    ].whereType<String>().where((v) => v.isNotEmpty).join(' – ');
    final task = work.projectTasks
        .where((t) => t['id'] == row['task'])
        .firstOrNull;
    final event = work.schedule
        .where((e) => e['id'] == row['event'])
        .firstOrNull;
    final source = [
      row['source'],
      if (row['workMode'] != 'Unspecified') row['workMode'],
      if (row['chargeable'] == true) 'Chargeable',
    ].whereType<String>().where((s) => s.isNotEmpty).join(' · ');
    final project = [
      row['client'],
      if (row['project'] != null) work.project(row['project']),
    ].whereType<String>().where((s) => s.isNotEmpty).join(' · ');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Material(
          color: c.brightness == Brightness.dark
              ? const Color(0xff102448)
              : const Color(0xffe8f1ff),
          borderRadius: BorderRadius.circular(24),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    Text(
                      DateFormat('EEE, d MMM y').format(day),
                      style: _homeText(14),
                    ),
                    if ((row['status'] ?? '').isNotEmpty)
                      StatusTag(row['status']),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          FittedBox(
                            fit: BoxFit.scaleDown,
                            child: Text(
                              range.isEmpty ? 'No time recorded' : range,
                              style: _homeText(
                                range.isEmpty ? 18 : 26,
                                color: c.primary,
                              ).copyWith(fontFeatures: times.fontFeatures),
                            ),
                          ),
                          if (to > from) ...[
                            const SizedBox(height: 4),
                            Text(
                              '${_duration(to - from)} logged',
                              style: _homeText(14),
                            ),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    const SizedBox(
                      width: 64,
                      height: 56,
                      child: _Orbi('orbi-logbook'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        if (row['member'] != null && row['member'] != work.me['id'])
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Row(
              children: [
                work.face(row['member']),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(work.name(row['member']), style: _homeText(16)),
                ),
              ],
            ),
          ),
        for (final (icon, label) in [
          if ((row['category'] ?? '').isNotEmpty)
            (PhosphorIconsDuotone.notebook, row['category'] as String),
          if (source.isNotEmpty) (PhosphorIconsDuotone.briefcase, source),
          if (project.isNotEmpty) (PhosphorIconsDuotone.folderOpen, project),
          if (task != null)
            (PhosphorIconsDuotone.listChecks, task['title'] as String),
          if (event != null)
            (PhosphorIconsDuotone.calendarDots, event['title'] as String),
          if ((row['location'] ?? '').isNotEmpty)
            (PhosphorIconsDuotone.mapPin, row['location'] as String),
        ])
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: work.detailLine(icon, label, color: c.onSurface),
          ),
      ],
    );
  }
}

class _AgendaEntry extends StatelessWidget {
  const _AgendaEntry(this.work, this.row, this.event, this.day);
  final _WorkspaceState work;
  final RowData row;
  final bool event;
  final DateTime day;
  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    final allDay = row['allDay'] == true;
    final start = event
        ? allDay
              ? 'All day'
              : DateUtils.isSameDay(local(row['start']), day)
              ? clock(row['start'])
              : 'Earlier'
        : row['startTime'] ?? '';
    final end = event
        ? allDay
              ? ''
              : clock(row['end'])
        : row['endTime'] ?? '';
    final accent = _entryAccent(
      c,
      row,
      !event
          ? _Kind.activity
          : row['type'] == 'Onsite Visit'
          ? _Kind.onsite
          : _Kind.event,
    );
    final location = (row['location'] as String? ?? '').trim();
    final ticket = (row['ticket'] as String? ?? '').trim();
    final task = row['task'] == null
        ? null
        : work.projectTasks.where((t) => t['id'] == row['task']).firstOrNull;
    final meta = [
      event ? row['type'] : row['category'],
      if (row['project'] != null)
        work.project(row['project'])
      else if (!event)
        'Independent',
      if (task != null) task['title'],
      if (location.isNotEmpty) location,
      if (ticket.isNotEmpty) ticket,
    ].whereType<String>().join(' · ');
    final follow = _journalText(row['followUp']);
    final evidence =
        (row['files'] as List? ?? []).length +
        (row['links'] as List? ?? []).length;
    final (from, to) = timeRange(row, day);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 56,
            child: Padding(
              padding: const EdgeInsets.only(top: 9, right: 6),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  FittedBox(
                    child: Text(
                      start.isEmpty ? 'No time' : start,
                      style: _homeText(14),
                    ),
                  ),
                  if (end.isNotEmpty)
                    FittedBox(
                      child: Text(
                        end,
                        style: _homeText(13, color: c.onSurfaceVariant),
                      ),
                    ),
                ],
              ),
            ),
          ),
          Expanded(
            child: Material(
              color: Color.alphaBlend(
                accent.withValues(alpha: .095),
                c.surface,
              ),
              borderRadius: BorderRadius.circular(12),
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: () => work.details(row, event: event, origin: context),
                child: CustomPaint(
                  painter: _EntryEdge(accent, event),
                  child: Padding(
                    padding: EdgeInsets.fromLTRB(
                      event ? 18 : 14,
                      9,
                      10,
                      event && attendees(row).length > 1 ? 2 : 9,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          row['title'],
                          style: _homeText(15),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                        const SizedBox(height: 3),
                        Text(
                          meta,
                          style: _homeText(12, color: c.onSurfaceVariant),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                        if (!event) ...[
                          const SizedBox(height: 3),
                          if (row['required'] == true) ...[
                            Text(
                              follow.isEmpty
                                  ? 'Follow-up required'
                                  : 'Follow-up: $follow',
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: _homeText(13, color: c.error),
                            ),
                            const SizedBox(height: 6),
                          ],
                          Wrap(
                            spacing: 10,
                            runSpacing: 4,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            children: [
                              Text(
                                [
                                  row['status'],
                                  if (to > from) _duration(to - from),
                                ].whereType<String>().join(' · '),
                                style: _homeText(12, color: c.onSurfaceVariant),
                              ),
                              if (evidence > 0)
                                Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    const Icon(Icons.attach_file, size: 14),
                                    Text('$evidence', style: _homeText(13)),
                                  ],
                                ),
                            ],
                          ),
                        ],
                        if (event) _Crew(work, attendees(row)),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
