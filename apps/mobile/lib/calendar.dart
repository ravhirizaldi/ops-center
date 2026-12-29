part of 'main.dart';

class _PlanetDay extends StatelessWidget {
  const _PlanetDay(this.date, {required this.selected, required this.today});
  final DateTime date;
  final bool selected, today;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final foreground = colors.onSurface;
    return SizedBox(
      height: 40,
      child: Stack(
        alignment: Alignment.center,
        children: [
          if (selected)
            TweenAnimationBuilder<double>(
              tween: Tween(begin: .7, end: 1),
              duration: motion(context),
              curve: Curves.easeOutBack,
              builder: (_, t, planet) =>
                  Transform.scale(scale: t, child: planet),
              child: _art('date-planet', width: 48),
            )
          else if (today)
            Container(
              width: 32,
              height: 32,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                border: Border.all(color: foreground),
              ),
            ),
          Padding(
            padding: EdgeInsets.symmetric(horizontal: selected ? 8 : 4),
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                '${date.day}',
                style: times.copyWith(
                  fontSize: 16,
                  fontWeight: selected || today
                      ? FontWeight.w800
                      : FontWeight.w600,
                  color: selected ? _ink : foreground,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

Widget _flipDate(Widget child, Animation<double> animation) => AnimatedBuilder(
  animation: animation,
  child: child,
  builder: (_, face) {
    final outgoing = animation.status == AnimationStatus.reverse;
    final t = animation.value;
    return ExcludeSemantics(
      excluding: outgoing,
      child: Transform(
        alignment: Alignment.center,
        transform: Matrix4.identity()
          ..setEntry(3, 2, .002)
          ..rotateX((outgoing ? -1 : 1) * math.pi * (1 - t) / 2),
        child: Opacity(opacity: t, child: face),
      ),
    );
  },
);

class _JournalWeek extends StatelessWidget {
  const _JournalWeek(this.day, this.pick);
  final DateTime day;
  final ValueChanged<DateTime>? pick;

  @override
  Widget build(BuildContext context) {
    final today = DateUtils.dateOnly(now());
    final monday = DateUtils.addDaysToDate(day, 1 - day.weekday);
    final next = DateUtils.addDaysToDate(day, 7);
    final canAdvance = DateUtils.addDaysToDate(monday, 6).isBefore(today);
    void move(int direction) {
      if (direction > 0 && !canAdvance) return;
      pick?.call(
        direction < 0
            ? DateUtils.addDaysToDate(day, -7)
            : next.isAfter(today)
            ? today
            : next,
      );
    }

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onHorizontalDragEnd: (drag) {
        final velocity = drag.primaryVelocity!;
        if (velocity.abs() <= 120) return;
        final target = DateUtils.addDaysToDate(day, velocity < 0 ? 1 : -1);
        if (!target.isAfter(today)) pick?.call(target);
      },
      child: Column(
        children: [
          Row(
            children: [
              Expanded(
                child: TextButton.icon(
                  style: TextButton.styleFrom(
                    alignment: Alignment.centerLeft,
                    padding: EdgeInsets.zero,
                  ),
                  onPressed: pick == null
                      ? null
                      : () async {
                          final chosen = await pickMoment(
                            context,
                            'Choose date',
                            day,
                            latest: today,
                          );
                          if (context.mounted && chosen != null) pick!(chosen);
                        },
                  label: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: AnimatedSwitcher(
                      duration: motion(context),
                      transitionBuilder: _flipDate,
                      child: Text(
                        DateFormat('EEE, d MMM yyyy').format(day),
                        key: ValueKey(day),
                        style: _homeText(17),
                      ),
                    ),
                  ),
                  icon: const PhosphorIcon(
                    PhosphorIconsDuotone.calendarBlank,
                    size: 20,
                  ),
                ),
              ),
              if (day != today)
                TextButton(
                  style: TextButton.styleFrom(padding: EdgeInsets.zero),
                  onPressed: pick == null ? null : () => pick!(today),
                  child: const Text('Today'),
                ),
              IconButton(
                tooltip: 'Previous week',
                onPressed: pick == null ? null : () => move(-1),
                icon: const PhosphorIcon(PhosphorIconsBold.caretLeft, size: 18),
              ),
              IconButton(
                tooltip: 'Next week',
                onPressed: pick == null || !canAdvance ? null : () => move(1),
                icon: const PhosphorIcon(
                  PhosphorIconsBold.caretRight,
                  size: 18,
                ),
              ),
            ],
          ),
          Row(
            children: [
              for (var i = 0; i < 7; i++)
                Expanded(
                  child: _date(
                    context,
                    DateUtils.addDaysToDate(monday, i),
                    today,
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _date(BuildContext context, DateTime d, DateTime today) {
    final colors = Theme.of(context).colorScheme;
    final active = DateUtils.isSameDay(d, day);
    final future = d.isAfter(today);
    final ink = active
        ? colors.onPrimary
        : future
        ? colors.onSurfaceVariant
        : colors.onSurface;
    return Semantics(
      selected: active,
      button: true,
      enabled: !future,
      label: DateFormat.yMMMMEEEEd().format(d),
      child: InkWell(
        onTap: future || pick == null ? null : () => pick!(d),
        child: ExcludeSemantics(
          child: AnimatedContainer(
            duration: motion(context),
            curve: Curves.easeOutCubic,
            margin: const EdgeInsets.symmetric(horizontal: 2),
            padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 2),
            decoration: BoxDecoration(
              color: active
                  ? colors.primary
                  : future
                  ? null
                  : colors.surface,
              borderRadius: BorderRadius.circular(16),
              border: d == today && !active
                  ? Border.all(color: colors.primary)
                  : null,
            ),
            child: Column(
              children: [
                FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text('${d.day}', style: _homeText(18, color: ink)),
                ),
                const SizedBox(height: 4),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    DateFormat.E().format(d),
                    style: TextStyle(
                      color: ink,
                      fontSize: 12,
                      fontWeight: FontWeight.w400,
                    ),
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

enum _Mark {
  event('Events'),
  duty('On duty');

  const _Mark(this.label);
  final String label;

  Color color(ColorScheme colors) => switch (this) {
    _Mark.event => colors.primary,
    _Mark.duty => _recoveryColor(colors),
  };
}

class _CalendarFold extends StatelessWidget {
  const _CalendarFold(this.open, this.child, {this.fromBottom = false});
  final bool open, fromBottom;
  final Widget child;

  @override
  Widget build(BuildContext context) => TweenAnimationBuilder<double>(
    tween: Tween(end: open ? 1 : 0),
    duration: motion(context) * 1.5,
    curve: Curves.easeInOutCubic,
    child: child,
    builder: (_, t, child) => t == 0
        ? const SizedBox.shrink()
        : ClipRect(
            child: Align(
              alignment: fromBottom
                  ? Alignment.bottomCenter
                  : Alignment.topCenter,
              heightFactor: t,
              child: Opacity(opacity: t, child: child),
            ),
          ),
  );
}

class AgendaCalendar extends StatelessWidget {
  const AgendaCalendar({
    super.key,
    this.toggle,
    required this.day,
    required this.month,
    required this.events,
    required this.shifts,
    required this.pick,
  });
  final DateTime day;
  final bool month;
  final Iterable<RowData> events, shifts;
  final ValueChanged<DateTime> pick;
  final VoidCallback? toggle;

  // Expand only the visible dates. A shift ending at midnight belongs to the preceding day.
  Map<DateTime, Set<_Mark>> _marks(DateTime first, int length) {
    final last = DateUtils.addDaysToDate(first, length - 1);
    final marks = <DateTime, Set<_Mark>>{};
    void add(DateTime date, _Mark mark) => (marks[date] ??= {}).add(mark);
    void span(RowData row, _Mark mark) {
      final start = DateUtils.dateOnly(local(row['start']));
      final end = DateUtils.dateOnly(
        local(row['end']).subtract(const Duration(microseconds: 1)),
      );
      for (
        var d = start.isBefore(first) ? first : start;
        !d.isAfter(last) && !d.isAfter(end);
        d = DateUtils.addDaysToDate(d, 1)
      ) {
        add(d, mark);
      }
    }

    for (final event in events) {
      span(event, _Mark.event);
    }
    for (final shift in shifts) {
      span(shift, _Mark.duty);
    }
    return marks;
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final start = DateTime(day.year, day.month);
    final first = DateUtils.addDaysToDate(start, 1 - start.weekday);
    final cells =
        start.weekday - 1 + DateUtils.getDaysInMonth(day.year, day.month);
    final length = (cells / 7).ceil() * 7;
    final selectedWeek = (start.weekday + day.day - 2) ~/ 7 * 7;
    final marks = _marks(first, length);
    final today = DateUtils.dateOnly(now());
    final unit = month ? 'month' : 'week';
    Widget cell(int index) {
      final inWeek = index >= selectedWeek && index < selectedWeek + 7;
      final date = DateUtils.addDaysToDate(first, index);
      if (!inWeek && date.month != day.month) return const SizedBox.shrink();
      final child = _cell(context, date, today, marks, inWeek);
      return date.month == day.month ? child : _CalendarFold(!month, child);
    }

    Widget week(int offset) => Row(
      children: [
        for (var i = offset; i < offset + 7; i++) Expanded(child: cell(i)),
      ],
    );
    void move(int step) {
      if (!month) return pick(DateUtils.addDaysToDate(day, 7 * step));
      final target = DateUtils.addMonthsToMonthDate(day, step);
      final last = DateUtils.getDaysInMonth(target.year, target.month);
      pick(DateTime(target.year, target.month, math.min(day.day, last)));
    }

    return Material(
      color: colors.surface,
      clipBehavior: Clip.antiAlias,
      borderRadius: BorderRadius.circular(24),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onHorizontalDragEnd: (drag) {
          final velocity = drag.primaryVelocity!;
          if (velocity.abs() <= 120) return;
          final step = velocity < 0 ? 1 : -1;
          if (month) return move(step);
          pick(DateUtils.addDaysToDate(day, step));
        },
        child: Padding(
          padding: const EdgeInsets.fromLTRB(8, 4, 8, 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  Expanded(
                    child: TextButton(
                      style: TextButton.styleFrom(
                        alignment: Alignment.centerLeft,
                        foregroundColor: colors.onSurface,
                      ),
                      onPressed: () async {
                        final chosen = await pickMoment(
                          context,
                          'Choose date',
                          day,
                        );
                        if (context.mounted && chosen != null) pick(chosen);
                      },
                      child: Row(
                        children: [
                          Flexible(
                            child: FittedBox(
                              fit: BoxFit.scaleDown,
                              child: AnimatedSwitcher(
                                duration: motion(context),
                                transitionBuilder: _flipDate,
                                child: Text(
                                  DateFormat.yMMMM().format(day),
                                  key: ValueKey(DateFormat.yM().format(day)),
                                  style: _homeText(18),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          const PhosphorIcon(
                            PhosphorIconsBold.caretDown,
                            size: 15,
                          ),
                        ],
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Previous $unit',
                    onPressed: () => move(-1),
                    icon: const PhosphorIcon(
                      PhosphorIconsBold.caretLeft,
                      size: 19,
                    ),
                  ),
                  IconButton(
                    tooltip: 'Next $unit',
                    onPressed: () => move(1),
                    icon: const PhosphorIcon(
                      PhosphorIconsBold.caretRight,
                      size: 19,
                    ),
                  ),
                  if (toggle != null)
                    IconButton(
                      tooltip: month ? 'Show week' : 'Show month',
                      onPressed: toggle,
                      icon: AnimatedSwitcher(
                        duration: motion(context),
                        transitionBuilder: _flipDate,
                        child: PhosphorIcon(
                          month
                              ? PhosphorIconsDuotone.rows
                              : PhosphorIconsDuotone.calendarDots,
                          key: ValueKey(month),
                          size: 21,
                        ),
                      ),
                    ),
                ],
              ),
              _CalendarFold(
                month,
                Column(
                  children: [
                    Row(
                      children: [
                        for (var i = 0; i < 7; i++)
                          Expanded(
                            child: Center(
                              child: FittedBox(
                                fit: BoxFit.scaleDown,
                                child: Text(
                                  DateFormat.E().format(
                                    DateUtils.addDaysToDate(first, i),
                                  ),
                                  style: TextStyle(
                                    color: colors.onSurface,
                                    fontWeight: FontWeight.w600,
                                    fontSize: 13,
                                    height: 2.2,
                                  ),
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                    for (var i = 0; i < selectedWeek; i += 7) week(i),
                  ],
                ),
                fromBottom: true,
              ),
              week(selectedWeek),
              _CalendarFold(
                month,
                Column(
                  children: [
                    for (var i = selectedWeek + 7; i < length; i += 7) week(i),
                    const Divider(height: 24),
                    Wrap(
                      spacing: 16,
                      runSpacing: 8,
                      alignment: WrapAlignment.center,
                      children: [
                        for (final mark in _Mark.values)
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              _dot(mark.color(colors), 8),
                              const SizedBox(width: 8),
                              Text(
                                mark.label,
                                style: TextStyle(
                                  color: colors.onSurface,
                                  fontSize: 13,
                                ),
                              ),
                            ],
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _dot(Color color, double size) => Container(
    height: size,
    width: size,
    decoration: BoxDecoration(shape: BoxShape.circle, color: color),
  );

  Widget _cell(
    BuildContext context,
    DateTime d,
    DateTime today,
    Map<DateTime, Set<_Mark>> marks,
    bool inWeek,
  ) {
    final colors = Theme.of(context).colorScheme;
    final selected = DateUtils.isSameDay(day, d);
    final current = today == d;
    final items = marks[d] ?? const <_Mark>{};
    return Semantics(
      button: true,
      selected: selected,
      label: [
        DateFormat.yMMMMEEEEd().format(d),
        if (current) 'Today',
        ...items.map((m) => m.label),
      ].join(', '),
      child: InkWell(
        onTap: () => pick(d),
        borderRadius: BorderRadius.circular(14),
        child: ExcludeSemantics(
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 48),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                _PlanetDay(d, selected: selected, today: current),
                if (inWeek)
                  _CalendarFold(
                    !month,
                    FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        DateFormat.E().format(d),
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: selected
                              ? colors.primary
                              : colors.onSurfaceVariant,
                        ),
                      ),
                    ),
                  ),
                SizedBox(
                  height: 8,
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      for (final mark in items)
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 1),
                          child: _dot(mark.color(colors), 6),
                        ),
                    ],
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
