part of 'main.dart';

const _dockOrder = [0, 2, 4, 3, 1];

class WorkDock extends StatelessWidget {
  const WorkDock({
    super.key,
    required this.page,
    required this.select,
    required this.count,
    required this.create,
    required this.creating,
    this.jumpFrom,
    this.jumpProgress = 1,
  });
  final double page;
  final int count;
  final ValueChanged<int> select;
  final VoidCallback? create;
  final bool creating;
  final double? jumpFrom;
  final double jumpProgress;

  @override
  Widget build(BuildContext context) {
    final light = Theme.of(context).brightness == Brightness.light;
    final from = jumpFrom ?? page;
    final t = jumpFrom == null
        ? 1.0
        : Curves.easeOutCubic.transform(jumpProgress);
    double weight(double p, int i) => (1 - (p - i).abs()).clamp(0.0, 1.0);
    final weights = List.generate(
      _dockOrder.length,
      (i) => weight(from, i) * (1 - t) + weight(page, i) * t,
    );
    final createSpace = 1 - weights.last;
    final small =
        MediaQuery.sizeOf(context).width < 352 ||
        MediaQuery.textScalerOf(context).scale(14) > 18;
    return SafeArea(
      top: false,
      minimum: EdgeInsets.fromLTRB(small ? 4 : 8, 8, small ? 4 : 8, 8),
      child: Row(
        children: [
          Expanded(
            child: Material(
              color: light ? Colors.white : _ink,
              elevation: light ? 2 : 8,
              shadowColor: light
                  ? const Color(0x40143161)
                  : const Color(0x66151521),
              borderRadius: BorderRadius.circular(40),
              clipBehavior: Clip.antiAlias,
              child: Padding(
                padding: const EdgeInsets.all(4),
                child: LayoutBuilder(
                  builder: (_, bounds) =>
                      _track(context, bounds.maxWidth, small, weights, from, t),
                ),
              ),
            ),
          ),
          if (createSpace > 0)
            IgnorePointer(
              ignoring: createSpace < 1,
              child: Align(
                widthFactor: createSpace,
                heightFactor: 1,
                child: Transform.scale(
                  scale: createSpace,
                  child: Padding(
                    padding: const EdgeInsets.only(left: 8),
                    child: SizedBox.square(
                      dimension: 56,
                      child: IconButton.filled(
                        style: IconButton.styleFrom(
                          backgroundColor: _sun,
                          foregroundColor: _ink,
                          elevation: light ? 3 : 5,
                          shadowColor: light
                              ? const Color(0x55a94c0b)
                              : const Color(0x771a172c),
                        ),
                        tooltip: 'Create',
                        onPressed: create,
                        icon: AnimatedRotation(
                          turns: creating ? .125 : 0,
                          duration: motion(context),
                          curve: Curves.easeOutBack,
                          child: const PhosphorIcon(
                            PhosphorIconsBold.plus,
                            size: 26,
                          ),
                        ),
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

  Widget _track(
    BuildContext context,
    double width,
    bool small,
    List<double> weights,
    double from,
    double t,
  ) {
    final light = Theme.of(context).brightness == Brightness.light;
    final extra = (width - 48 * _dockOrder.length).clamp(0.0, 72.0);
    final base = (width - extra) / _dockOrder.length;
    final widths = [for (final weight in weights) base + extra * weight];
    final lefts = <double>[];
    var cursor = 0.0;
    for (final width in widths) {
      lefts.add(cursor);
      cursor += width;
    }

    // Clip the selected artwork to one moving pill. The icon
    // changes exactly where the pill crosses it, even in OLED.
    Widget pill(double p, double share, double other) {
      final left = base * p + (p > other ? extra * (1 - share) : 0);
      final faces = Stack(
        children: [
          for (var i = p.floor(); i <= p.ceil(); i++)
            Positioned(
              left: lefts[i] - left,
              width: widths[i],
              top: 0,
              bottom: 0,
              child: _face(context, _dockOrder[i], small, weights[i], true),
            ),
        ],
      );
      return Positioned(
        left: left,
        width: base + extra * share,
        top: 0,
        bottom: 0,
        child: IgnorePointer(
          child: ExcludeSemantics(
            child: Opacity(
              opacity: share,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(32),
                child: ColoredBox(
                  color: light ? const Color(0xffe8f0ff) : Colors.white,
                  child: faces,
                ),
              ),
            ),
          ),
        ),
      );
    }

    return SizedBox(
      height: 52,
      child: Stack(
        children: [
          for (final (position, i) in _dockOrder.indexed)
            Positioned(
              key: ValueKey(i),
              left: lefts[position],
              width: widths[position],
              top: 0,
              bottom: 0,
              child: Semantics(
                button: true,
                selected: _dockOrder[page.round()] == i,
                label: i == 1 && count > 0
                    ? 'Alerts, $count active'
                    : destinations[i].label,
                onTap: () => select(i),
                child: ExcludeSemantics(
                  child: Tooltip(
                    message: destinations[i].label,
                    child: InkWell(
                      onTap: () => select(i),
                      child: weights[position] == 1
                          ? null
                          : _face(context, i, small, weights[position], false),
                    ),
                  ),
                ),
              ),
            ),
          if (t < 1) pill(from, 1 - t, page),
          pill(page, t, from),
        ],
      ),
    );
  }

  Widget _face(BuildContext context, int i, bool small, double t, bool active) {
    final d = destinations[i];
    final colors = Theme.of(context).colorScheme;
    final light = colors.brightness == Brightness.light;
    final color = active
        ? (light ? colors.primary : _ink)
        : (light ? colors.onSurfaceVariant : Colors.white);
    final icon = Badge.count(
      count: count,
      isLabelVisible: i == 1 && count > 0,
      child: PhosphorIcon(active ? d.active : d.icon, color: color, size: 22),
    );
    final reveal = (2 * t - 1).clamp(0.0, 1.0);
    final label = Flexible(
      child: Opacity(
        opacity: reveal,
        child: Align(
          widthFactor: small ? 1 : reveal,
          heightFactor: small ? reveal : 1,
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              d.label,
              style: _homeText(small ? 11 : 14, color: color),
            ),
          ),
        ),
      ),
    );
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 4),
      child: reveal == 0
          ? Center(child: icon)
          : small
          ? Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [icon, label],
            )
          : Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                icon,
                SizedBox(width: 4 * reveal),
                label,
              ],
            ),
    );
  }
}

class _Segment extends StatelessWidget {
  _Segment(String a, String b, bool second, ValueChanged<bool>? change)
    : this.tabs(
        [a, b],
        second ? b : a,
        change == null ? null : (v) => change(v == b),
      );
  const _Segment.tabs(this.labels, this.selected, this.change);
  final List<String> labels;
  final String selected;
  final ValueChanged<String>? change;
  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    final index = labels.indexOf(selected);
    void pick(String value) {
      if (selected == value || change == null) return;
      change!(value);
    }

    return GestureDetector(
      onHorizontalDragEnd: (d) {
        final step = (d.primaryVelocity ?? 0).sign.toInt();
        pick(labels[(index + step).clamp(0, labels.length - 1)]);
      },
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: 8),
        padding: const EdgeInsets.all(4),
        decoration: BoxDecoration(
          color: c.onSurface.withValues(alpha: .08),
          borderRadius: BorderRadius.circular(28),
        ),
        child: Stack(
          children: [
            Positioned.fill(
              child: AnimatedAlign(
                duration: motion(context),
                curve: Curves.easeOutCubic,
                alignment: Alignment(-1 + 2 * index / (labels.length - 1), 0),
                child: FractionallySizedBox(
                  widthFactor: 1 / labels.length,
                  heightFactor: 1,
                  child: Material(
                    color: c.brightness == Brightness.dark
                        ? Color.alphaBlend(
                            c.primary.withValues(alpha: .14),
                            c.surface,
                          )
                        : c.surface,
                    elevation: 3,
                    shadowColor: const Color(0x55141426),
                    borderRadius: BorderRadius.circular(24),
                  ),
                ),
              ),
            ),
            Row(
              children: [
                for (final v in labels)
                  Expanded(
                    child: Semantics(
                      selected: v == selected,
                      child: TextButton(
                        style: TextButton.styleFrom(
                          padding: const EdgeInsets.symmetric(horizontal: 4),
                          foregroundColor: v == selected
                              ? c.primary
                              : c.onSurfaceVariant,
                          disabledForegroundColor: v == selected
                              ? c.primary
                              : c.onSurfaceVariant,
                        ),
                        onPressed: change == null ? null : () => pick(v),
                        child: Text(
                          v,
                          style: const TextStyle(fontWeight: FontWeight.w700),
                          textAlign: TextAlign.center,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _Rise extends StatelessWidget {
  const _Rise(this.index, this.child);
  final int index;
  final Widget child;
  @override
  Widget build(BuildContext context) => TweenAnimationBuilder<double>(
    duration: motion(context) * 2,
    tween: Tween(begin: 0, end: 1),
    child: child,
    builder: (_, value, child) {
      final t = Curves.easeOutCubic.transform(
        Interval(math.min(index, 4) * .09, 1).transform(value),
      );
      return Transform.translate(
        offset: Offset(0, 24 * (1 - t)),
        child: Opacity(opacity: t, child: child),
      );
    },
  );
}

class _Segments extends StatelessWidget {
  const _Segments(this.value, this.total, {required this.accent});
  final int value, total;
  final Color accent;
  @override
  Widget build(BuildContext context) {
    final n = total.clamp(1, 24);
    return TweenAnimationBuilder<double>(
      duration: motion(context) * 2,
      tween: Tween(begin: 0, end: total == 0 ? 0 : value / total),
      curve: Curves.easeOutCubic,
      builder: (_, progress, _) => Row(
        children: [
          for (int i = 0; i < n; i++)
            Expanded(
              child: Container(
                height: 10,
                margin: const EdgeInsets.symmetric(horizontal: 1),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(3),
                  color: Color.lerp(
                    Theme.of(context).progressIndicatorTheme.linearTrackColor,
                    accent,
                    (progress * n - i).clamp(0.0, 1.0),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
