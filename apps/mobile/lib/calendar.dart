part of 'main.dart';

class _JournalWeek extends StatelessWidget {
  const _JournalWeek(this.day, this.pick);
  final DateTime day;
  final ValueChanged<DateTime>? pick;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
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

    return Material(
      color: Theme.of(context).scaffoldBackgroundColor,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onHorizontalDragEnd: (drag) {
          final velocity = drag.primaryVelocity!;
          if (velocity.abs() <= 120) return;
          final target = DateUtils.addDaysToDate(day, velocity < 0 ? 1 : -1);
          if (!target.isAfter(today)) pick?.call(target);
        },
        child: Column(
          children: [
            _Scene(
              _lilac,
              'orbi',
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Semantics(
                    button: true,
                    label: 'Choose date',
                    child: InkWell(
                      onTap: pick == null
                          ? null
                          : () async {
                              final chosen = await pickMoment(
                                context,
                                'Choose date',
                                day,
                                latest: today,
                              );
                              if (context.mounted && chosen != null) {
                                pick!(chosen);
                              }
                            },
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          FittedBox(
                            fit: BoxFit.scaleDown,
                            child: Text(
                              DateFormat.EEEE().format(day),
                              style: _display(32),
                            ),
                          ),
                          const SizedBox(height: 4),
                          Row(
                            children: [
                              Flexible(
                                child: Text(
                                  DateFormat('d MMM yyyy').format(day),
                                  style: times.copyWith(
                                    color: colors.onSurfaceVariant,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              PhosphorIcon(
                                PhosphorIconsBold.caretDown,
                                color: colors.onSurfaceVariant,
                                size: 14,
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                  Wrap(
                    children: [
                      IconButton(
                        tooltip: 'Previous week',
                        color: colors.onSurface,
                        onPressed: pick == null ? null : () => move(-1),
                        icon: const PhosphorIcon(
                          PhosphorIconsBold.arrowLeft,
                          size: 19,
                        ),
                      ),
                      IconButton(
                        tooltip: 'Next week',
                        color: colors.onSurface,
                        disabledColor: colors.outline,
                        onPressed: !canAdvance || pick == null
                            ? null
                            : () => move(1),
                        icon: const PhosphorIcon(
                          PhosphorIconsBold.arrowRight,
                          size: 19,
                        ),
                      ),
                      if (!DateUtils.isSameDay(day, today))
                        TextButton(
                          onPressed: pick == null ? null : () => pick!(today),
                          style: TextButton.styleFrom(
                            foregroundColor: colors.primary,
                            backgroundColor: colors.surface,
                          ),
                          child: const Text('Today'),
                        ),
                    ],
                  ),
                ],
              ),
              footer: Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                child: _Glass(
                  radius: BorderRadius.circular(16),
                  child: Padding(
                    padding: const EdgeInsets.all(4),
                    child: Stack(
                      children: [
                        Positioned.fill(
                          child: AnimatedAlign(
                            alignment: Alignment((day.weekday - 4) / 3, 0),
                            duration: motion(context),
                            curve: Curves.easeOutCubic,
                            child: FractionallySizedBox(
                              widthFactor: 1 / 7,
                              heightFactor: 1,
                              child: DecoratedBox(
                                decoration: BoxDecoration(
                                  borderRadius: BorderRadius.circular(12),
                                  color: colors.primary,
                                ),
                              ),
                            ),
                          ),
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
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _date(BuildContext context, DateTime d, DateTime today) {
    final colors = Theme.of(context).colorScheme;
    final active = DateUtils.isSameDay(d, day);
    final future = d.isAfter(today);
    final color = active
        ? colors.onPrimary
        : future
        ? colors.onSurfaceVariant
        : colors.onSurface;
    return Semantics(
      selected: active,
      button: true,
      label: DateFormat.yMMMMEEEEd().format(d),
      child: InkWell(
        onTap: future || pick == null ? null : () => pick!(d),
        child: ExcludeSemantics(
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Column(
              children: [
                FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    DateFormat.E().format(d),
                    style: TextStyle(
                      color: color,
                      fontSize: 12,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  '${d.day}',
                  style: _display(18).copyWith(
                    color: color,
                    decoration: d == today && !active
                        ? TextDecoration.underline
                        : null,
                    decorationColor: colors.primary,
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
  duty('On duty'),
  task('Tasks due');

  const _Mark(this.label);
  final String label;

  Color color(ColorScheme colors) => switch (this) {
    _Mark.event => colors.primary,
    _Mark.duty => _recoveryColor(colors),
    _Mark.task =>
      colors.brightness == Brightness.dark
          ? const Color(0xffffbd71)
          : const Color(0xffa85400),
  };
}

class AgendaCalendar extends StatelessWidget {
  const AgendaCalendar({
    super.key,
    required this.day,
    required this.month,
    required this.events,
    required this.shifts,
    required this.tasks,
    required this.pick,
  });
  final DateTime day;
  final bool month;
  final Iterable<RowData> events, shifts, tasks;
  final ValueChanged<DateTime> pick;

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
    for (final task in tasks) {
      if (task['status'] == 'Done') continue;
      final due = DateTime.parse(task['end']);
      if (!due.isBefore(first) && !due.isAfter(last)) add(due, _Mark.task);
    }
    return marks;
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final start = month ? DateTime(day.year, day.month) : day;
    final first = DateUtils.addDaysToDate(start, 1 - start.weekday);
    final cells =
        start.weekday - 1 + DateUtils.getDaysInMonth(day.year, day.month);
    final length = month ? (cells / 7).ceil() * 7 : 7;
    final marks = _marks(first, length);
    final today = DateUtils.dateOnly(now());
    final unit = month ? 'month' : 'week';
    void move(int step) {
      if (!month) return pick(DateUtils.addDaysToDate(day, 7 * step));
      final target = DateUtils.addMonthsToMonthDate(day, step);
      final last = DateUtils.getDaysInMonth(target.year, target.month);
      pick(DateTime(target.year, target.month, math.min(day.day, last)));
    }

    return _LightField(
      _sky,
      fade: true,
      child: Material(
        type: MaterialType.transparency,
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
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: Column(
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
                                child: Text(
                                  DateFormat.yMMMM().format(day),
                                  style: _display(24),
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
                    if (!DateUtils.isSameDay(day, today))
                      IconButton(
                        tooltip: 'Today',
                        color: colors.primary,
                        onPressed: () => pick(today),
                        icon: const PhosphorIcon(
                          PhosphorIconsDuotone.calendarDot,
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
                  ],
                ),
                Row(
                  children: [
                    for (var i = 0; i < 7; i++)
                      Expanded(
                        child: Center(
                          child: Text(
                            DateFormat.E().format(
                              DateUtils.addDaysToDate(first, i),
                            ),
                            style: TextStyle(
                              color: colors.onSurface,
                              fontWeight: FontWeight.w600,
                              fontSize: 12,
                              height: 2.2,
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
                AnimatedSize(
                  duration: motion(context),
                  curve: Curves.easeOutCubic,
                  alignment: Alignment.topCenter,
                  child: Column(
                    children: [
                      for (var week = 0; week < length; week += 7)
                        Row(
                          children: [
                            for (var i = 0; i < 7; i++)
                              Expanded(
                                child:
                                    month &&
                                        (week + i < start.weekday - 1 ||
                                            week + i >= cells)
                                    ? const SizedBox.shrink()
                                    : _cell(
                                        context,
                                        DateUtils.addDaysToDate(
                                          first,
                                          week + i,
                                        ),
                                        today,
                                        marks,
                                      ),
                              ),
                          ],
                        ),
                    ],
                  ),
                ),
                const Divider(height: 20, indent: 10, endIndent: 10),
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
                              fontSize: 12,
                            ),
                          ),
                        ],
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
                Container(
                  constraints: const BoxConstraints(
                    minHeight: 32,
                    minWidth: 32,
                  ),
                  decoration: BoxDecoration(
                    color: selected ? colors.primary : Colors.transparent,
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(
                      color: current ? colors.primary : Colors.transparent,
                    ),
                  ),
                  child: Center(
                    widthFactor: 1,
                    heightFactor: 1,
                    child: Text(
                      '${d.day}',
                      style: times.copyWith(
                        fontSize: 16,
                        fontWeight: selected || current
                            ? FontWeight.w700
                            : FontWeight.w500,
                        color: selected ? colors.onPrimary : colors.onSurface,
                      ),
                    ),
                  ),
                ),
                SizedBox(
                  height: 11,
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
