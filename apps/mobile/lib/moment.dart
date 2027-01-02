part of 'main.dart';

Future<DateTime?> pickMoment(
  BuildContext context,
  String title,
  DateTime initial, {
  DateTime? latest,
  bool time = false,
  DateTime? start,
}) {
  FocusScope.of(context).unfocus();
  if (time) {
    return workSheet<DateTime>(
      context,
      title,
      (_) => _ClockPicker(initial, start),
      icon: PhosphorIconsDuotone.clock,
    );
  }
  final today = DateUtils.dateOnly(now());
  final first = DateTime(1);
  final last = DateUtils.dateOnly(latest ?? DateTime(9999, 12, 31));
  final day = initial.isAfter(last) ? last : DateUtils.dateOnly(initial);
  return workSheet<DateTime>(
    context,
    title,
    (c) => Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Wrap(
          spacing: 8,
          alignment: WrapAlignment.center,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            const SizedBox(width: 64, height: 48, child: _Orbi('orbi-logbook')),
            for (final (label, offset, icon) in [
              if (latest != null) ('Yesterday', -1, Icons.history_rounded),
              ('Today', 0, Icons.today_rounded),
              if (latest == null) ('Tomorrow', 1, Icons.arrow_forward_rounded),
            ])
              if (!DateUtils.addDaysToDate(today, offset).isAfter(last))
                TextButton.icon(
                  onPressed: () =>
                      Navigator.pop(c, DateUtils.addDaysToDate(today, offset)),
                  icon: Icon(icon, size: 18),
                  label: Text(label),
                ),
          ],
        ),
        const Divider(height: 8),
        // Fractional month widths cause PageView rounding errors far from year 1.
        LayoutBuilder(
          builder: (_, b) => Center(
            child: SizedBox(
              width: math.min(420.0, b.maxWidth.floorToDouble()),
              child: CalendarDatePicker(
                initialDate: day,
                firstDate: first,
                lastDate: last,
                currentDate: today,
                onDateChanged: (d) => Navigator.pop(c, d),
              ),
            ),
          ),
        ),
      ],
    ),
    icon: PhosphorIconsDuotone.calendarBlank,
    action: (c) => IconButton(
      tooltip: 'Type date',
      icon: const Icon(Icons.keyboard_alt_outlined),
      onPressed: () async {
        final d = await showDatePicker(
          context: c,
          helpText: title,
          confirmText: 'Done',
          initialEntryMode: DatePickerEntryMode.inputOnly,
          currentDate: today,
          initialDate: day,
          firstDate: first,
          lastDate: last,
        );
        if (c.mounted && d != null) Navigator.pop(c, d);
      },
    ),
  );
}

class _ClockPicker extends StatefulWidget {
  const _ClockPicker(this.initial, this.start);
  final DateTime initial;
  final DateTime? start;
  @override
  State<_ClockPicker> createState() => _ClockPickerState();
}

class _ClockPickerState extends State<_ClockPicker> {
  late final hours = FixedExtentScrollController(
    initialItem: widget.initial.hour,
  );
  late final minutes = FixedExtentScrollController(
    initialItem: widget.initial.minute,
  );

  @override
  void dispose() {
    hours.dispose();
    minutes.dispose();
    super.dispose();
  }

  TimeOfDay get selected => TimeOfDay(
    hour: hours.selectedItem % 24,
    minute: minutes.selectedItem % 60,
  );
  void finish(TimeOfDay time) {
    final d = widget.initial;
    Navigator.pop(
      context,
      tz.TZDateTime(tz.local, d.year, d.month, d.day, time.hour, time.minute),
    );
  }

  Future<void> typeTime() async {
    final time = await showTimePicker(
      context: context,
      initialTime: selected,
      initialEntryMode: TimePickerEntryMode.inputOnly,
      confirmText: 'Done',
      builder: (c, child) => MediaQuery(
        data: MediaQuery.of(c).copyWith(alwaysUse24HourFormat: true),
        child: child!,
      ),
    );
    if (mounted && time != null) finish(time);
  }

  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    final start = widget.start;
    final extent = math.max(
      52.0,
      MediaQuery.textScalerOf(context).scale(32) + 12,
    );
    final style = times.copyWith(
      fontFamily: 'Inter',
      fontSize: 32,
      fontWeight: FontWeight.w500,
      color: c.onSurface,
    );
    Widget wheel(
      String label,
      FixedExtentScrollController controller,
      int count,
    ) => Expanded(
      child: Semantics(
        label: label,
        child: CupertinoPicker(
          scrollController: controller,
          itemExtent: extent,
          looping: true,
          selectionOverlay: null,
          onSelectedItemChanged: null,
          children: [
            for (int i = 0; i < count; i++)
              Center(child: Text(i.toString().padLeft(2, '0'), style: style)),
          ],
        ),
      ),
    );
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  onPressed: () => finish(TimeOfDay.fromDateTime(now())),
                  icon: const Icon(Icons.access_time_rounded, size: 18),
                  label: const Text('Now'),
                ),
              ),
            ),
            const SizedBox(width: 64, height: 48, child: _Orbi('orbi-clock')),
            Expanded(
              child: Align(
                alignment: Alignment.centerRight,
                child: TextButton.icon(
                  onPressed: typeTime,
                  icon: const Icon(Icons.keyboard_alt_outlined, size: 20),
                  label: const Text('Type time'),
                ),
              ),
            ),
          ],
        ),
        SizedBox(
          height: extent * 4.5,
          child: Stack(
            alignment: Alignment.center,
            children: [
              Container(
                height: extent,
                decoration: BoxDecoration(
                  color: c.primary.withValues(alpha: .1),
                  borderRadius: BorderRadius.circular(16),
                ),
              ),
              Row(
                children: [
                  wheel('Hours', hours, 24),
                  Text(':', style: style.copyWith(color: c.primary)),
                  wheel('Minutes', minutes, 60),
                ],
              ),
            ],
          ),
        ),
        if (start != null &&
            DateUtils.isSameDay(start, widget.initial) &&
            start.hour * 60 + start.minute + 15 < 1440) ...[
          const SizedBox(height: 8),
          Wrap(
            alignment: WrapAlignment.center,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                'From ${DateFormat.Hm().format(start)}',
                style: _homeText(14, color: c.onSurfaceVariant),
              ),
              for (final n in [15, 30, 60])
                if (start.hour * 60 + start.minute + n < 1440)
                  TextButton(
                    onPressed: () => finish(
                      TimeOfDay.fromDateTime(start.add(Duration(minutes: n))),
                    ),
                    child: Text(n == 60 ? '+1h' : '+${n}m'),
                  ),
            ],
          ),
        ],
        const SizedBox(height: 16),
        FilledButton.icon(
          onPressed: () => finish(selected),
          icon: const Icon(Icons.check_rounded, size: 20),
          label: const Text('Done'),
        ),
      ],
    );
  }
}
