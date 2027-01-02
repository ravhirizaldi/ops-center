part of 'main.dart';

Future<List<RowData>> dailyRows(String day, {String? member}) async {
  final rows = <RowData>[];
  String cursor = '';
  do {
    final scope = member == null ? '' : '&member=$member';
    final data = await api('daily?from=$day&to=$day$scope&limit=250$cursor');
    rows.addAll((data['items'] as List).cast<RowData>());
    cursor = data['before'] == null ? '' : '&before=${data['before']}';
  } while (cursor.isNotEmpty);
  return rows;
}

// All layout coordinates are workspace wall-clock minutes, with an exclusive end.
(int, int) timeRange(RowData row, DateTime day) {
  int minutes(String time) =>
      int.parse(time.substring(0, 2)) * 60 + int.parse(time.substring(3, 5));
  if (row['start'] == null) {
    if ((row['startTime'] ?? '').isEmpty || (row['endTime'] ?? '').isEmpty) {
      return (0, 0);
    }
    return (minutes(row['startTime']), minutes(row['endTime']));
  }
  final a = local(row['start']), b = local(row['end']);
  return (
    DateUtils.isSameDay(a, day) ? a.hour * 60 + a.minute : 0,
    DateUtils.isSameDay(b, day) ? b.hour * 60 + b.minute : 1440,
  );
}

// A connected cluster shares its widest lane count. Touching intervals reuse a lane.
List<({int lane, int count})> timelineLanes(List<(int, int)> spans) {
  final result = List.filled(spans.length, (lane: 0, count: 1));
  final order = List.generate(spans.length, (i) => i)
    ..sort((i, j) {
      final cmp = spans[i].$1.compareTo(spans[j].$1);
      return cmp == 0 ? i.compareTo(j) : cmp;
    });
  final ends = <int>[], cluster = <int>[];
  void flush() {
    for (final i in cluster) {
      result[i] = (lane: result[i].lane, count: ends.length);
    }
    ends.clear();
    cluster.clear();
  }

  var until = 0;
  for (final i in order) {
    final (start, end) = spans[i];
    if (start >= until) flush();
    final free = ends.indexWhere((v) => v <= start);
    final lane = free < 0 ? ends.length : free;
    if (free < 0) {
      ends.add(end);
    } else {
      ends[free] = end;
    }
    result[i] = (lane: lane, count: 1);
    cluster.add(i);
    until = math.max(until, end);
  }
  flush();
  return result;
}

enum _Kind {
  event('Event', _blue, PhosphorIconsDuotone.calendarDots),
  onsite('Onsite', Color(0xffa4410b), PhosphorIconsDuotone.mapPin),
  activity('Activity', Color(0xff006e67), PhosphorIconsDuotone.notebook),
  standby('Standby', Color(0xff6042a8), PhosphorIconsDuotone.shieldCheck);

  const _Kind(this.label, this.color, this.icon);
  final String label;
  final Color color;
  final PhosphorDuotoneIconData icon;
}

Set<String> _people(RowData r, _Kind kind) => switch (kind) {
  _Kind.onsite when r['member'] != null => {r['member']},
  _Kind.event || _Kind.onsite => attendees(r),
  _Kind.activity => {r['member']},
  _Kind.standby => {r['member'], if (r['backup'] != null) r['backup']},
};

class _Slot {
  _Slot(this.row, this.kind, DateTime day, this.title, this.open)
    : span = timeRange(row, day),
      people = _people(row, kind);
  final RowData row;
  final _Kind kind;
  final String title;
  final VoidCallback open;
  final Set<String> people;
  final (int, int) span;
  bool get timed => row['allDay'] != true && span.$2 > span.$1;
  String get when => kind == _Kind.activity
      ? (timed
            ? '${row['startTime']} – ${row['endTime']}'
            : (row['startTime'] ?? '').isEmpty
            ? 'No time'
            : row['startTime'])
      : row['allDay'] == true
      ? 'All day'
      : '${clock(row['start'])} – ${clock(row['end'])}';
}

class _Timeline extends StatefulWidget {
  _Timeline(this.work, this.day, this.synced) : team = work.teamCalendar;
  final _WorkspaceState work;
  final DateTime day;
  final DateTime? synced;
  final bool team;
  @override
  State<_Timeline> createState() => _TimelineState();
}

class _TimelineState extends State<_Timeline> {
  _WorkspaceState get w => widget.work;
  late Future<List<RowData>> daily = fetch();
  // Mine and Workspace filter the same authorized day, without clearing the grid.
  Future<List<RowData>> fetch() => dailyRows(dateKey(widget.day));

  @override
  void didUpdateWidget(_Timeline old) {
    super.didUpdateWidget(old);
    if (old.synced != widget.synced ||
        !DateUtils.isSameDay(old.day, widget.day)) {
      daily = fetch();
    }
  }

  final horizontal = ScrollController(), vertical = ScrollController();
  final pointers = <int, Offset>{};
  double scale = 72, distance = 0, drag = 0;
  bool full = false, agenda = true;
  @override
  void dispose() {
    horizontal.dispose();
    vertical.dispose();
    super.dispose();
  }

  void zoom(double next, {double? focal}) {
    final previous = scale;
    next = next.clamp(72, 216);
    if (next == scale) return;
    final offset = vertical.offset;
    final top =
        vertical.position.maxScrollExtent +
        vertical.position.viewportDimension -
        gridHeight -
        32;
    final anchor =
        offset + (focal ?? vertical.position.viewportDimension / 2) - top;
    setState(() => scale = next);
    if (anchor <= 0) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !vertical.hasClients) return;
      vertical.jumpTo(
        (offset + anchor * (next / previous - 1)).clamp(
          0.0,
          vertical.position.maxScrollExtent,
        ),
      );
    });
  }

  double gridHeight = 0;
  Future<void> filters() async {
    var ids = {...w.timelineMembers}, types = {...w.timelineTypes};
    String? project = w.calendarProject;
    final ok = await workSheet<bool>(
      context,
      'Timeline filters',
      (c) => StatefulBuilder(
        builder: (context, update) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (w.calendarScope != 'Onsite') ...[
              Text('Record types', style: _display(18)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                children: [
                  for (final k in _Kind.values)
                    ChoiceChip(
                      label: Text(k.label),
                      selected: types.contains(k.label),
                      onSelected: (v) => update(() {
                        if (v) {
                          types.add(k.label);
                        } else {
                          types.remove(k.label);
                        }
                      }),
                    ),
                ],
              ),
              const SizedBox(height: 16),
            ],
            PickField(
              title: 'Project',
              icon: PhosphorIconsDuotone.folderOpen,
              value: project,
              choices: {
                null: 'All projects',
                for (final p in w.projects)
                  if (!p['archived'] || p['id'] == project) p['id']: p['name'],
              },
              onPick: (id) => update(() => project = id),
            ),
            if (widget.team)
              _PeopleField(
                title: 'Members',
                people: {for (final u in w.users) u['id']: u['name']},
                face: w.face,
                value: ids,
                onChanged: (value) => update(() => ids = value),
              ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: () => Navigator.pop(c, true),
              child: const Text('Apply filters'),
            ),
            TextButton(
              onPressed: () {
                ids.clear();
                types.clear();
                project = null;
                Navigator.pop(c, true);
              },
              child: const Text('Clear filters'),
            ),
          ],
        ),
      ),
    );
    if (mounted && ok == true) {
      w.timelineMembers = ids;
      w.timelineTypes = types;
      w.calendarProject = project;
      w.timelineView();
    }
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<List<RowData>>(
    future: daily,
    builder: (context, snapshot) {
      final day = widget.day, team = widget.team;
      final members = team ? w.timelineMembers : <String>{w.me['id']};
      final visitsOnly = w.calendarScope == 'Onsite';
      final compact = agenda || visitsOnly;
      final types = visitsOnly ? const <String>{} : w.timelineTypes;
      bool include(RowData r, _Kind kind) =>
          (w.calendarProject == null || w.calendarProject == r['project']) &&
          (visitsOnly
              ? kind == _Kind.onsite
              : types.isEmpty || types.contains(kind.label)) &&
          (members.isEmpty || _people(r, kind).any(members.contains));
      _Kind kind(RowData r) =>
          r['type'] == 'Onsite Visit' ? _Kind.onsite : _Kind.event;
      final events = w.schedule.where((r) => include(r, kind(r))).toList();
      final onsite = w.availability
          .where((r) => r['status'] == 'Onsite' && include(r, _Kind.onsite))
          .toList();
      final shifts = w.roster.where((r) => include(r, _Kind.standby)).toList();
      final logs = snapshot.connectionState == ConnectionState.done
          ? (snapshot.data ?? const <RowData>[])
                .where(
                  (r) => visitsOnly
                      ? r['event'] != null
                      : include(r, _Kind.activity),
                )
                .toList()
          : <RowData>[];
      final parents = <String, RowData>{
        if (compact || !w.columns)
          for (final e in events)
            if (onDay(e, day)) e['id']: e,
      };
      final tasks = <String, RowData>{
        if (!visitsOnly && (compact || !w.columns))
          for (final t in w.projectTasks) t['id']: t,
      };
      final contributions = <String, List<RowData>>{};
      logs.removeWhere((r) {
        final parent = parents[r['event']] ?? tasks[r['task']];
        if (parent == null) return false;
        (contributions[parent['id']] ??= []).add(r);
        return true;
      });
      _Slot group(RowData parent, _Kind type, {bool task = false}) {
        final rows = contributions[parent['id']] ?? [];
        void open() {
          if (task) {
            w.previewTask(parent);
          } else {
            w.details(parent, event: true);
          }
        }

        final linkedTasks = type == _Kind.onsite
            ? w.projectTasks
                  .where(
                    (t) =>
                        t['id'] == parent['task'] ||
                        rows.any((r) => r['task'] == t['id']),
                  )
                  .toList()
            : const <RowData>[];
        if (rows.isEmpty && linkedTasks.isEmpty) {
          return _Slot(parent, type, day, parent['title'], open);
        }
        final title = rows.isEmpty
            ? parent['title'] as String
            : '${parent['title']} · ${rows.length} ${rows.length == 1 ? 'activity' : 'activities'}';
        if (task) {
          rows.sort(
            (a, b) => (a['startTime'] as String).compareTo(b['startTime']),
          );
        }
        final slot = _Slot(
          task
              ? {
                  ...rows.first,
                  'startTime': compact ? rows.first['startTime'] : '',
                  'endTime': compact && rows.length == 1
                      ? rows.first['endTime']
                      : '',
                }
              : parent,
          type,
          day,
          title,
          () {
            workSheet<void>(
              context,
              title,
              (c) => Column(
                children: [
                  TextButton(
                    onPressed: () {
                      Navigator.pop(c);
                      open();
                    },
                    child: Text(task ? 'Open task' : 'Open event'),
                  ),
                  for (final linked in linkedTasks)
                    ListTile(
                      leading: const Icon(Icons.task_alt),
                      title: Text(linked['title']),
                      subtitle: Text('Task · ${linked['status']}'),
                      onTap: () {
                        Navigator.pop(c);
                        w.previewTask(linked);
                      },
                    ),
                  for (final r in rows)
                    ListTile(
                      title: Text('${w.name(r['member'])} · ${r['title']}'),
                      subtitle: Text(
                        [
                          r['startTime'],
                          r['endTime'],
                        ].where((v) => v != '').join(' – '),
                      ),
                      onTap: () {
                        Navigator.pop(c);
                        w.details(r);
                      },
                    ),
                ],
              ),
            );
          },
        );
        if (type != _Kind.onsite) {
          slot.people.addAll(rows.map<String>((r) => r['member']));
        }
        return slot;
      }

      final slots = [
        for (final r in events)
          if (onDay(r, day)) group(r, kind(r)),
        for (final r in onsite)
          if (onDay(r, day))
            _Slot(
              r,
              _Kind.onsite,
              day,
              (r['location'] ?? '').isEmpty
                  ? w.project(r['project'])
                  : r['location'],
              () => w.agendaSheet([r]),
            ),
        for (final id in contributions.keys)
          if (tasks.containsKey(id))
            group(tasks[id]!, _Kind.activity, task: true),
        if (!visitsOnly)
          for (final r in logs)
            _Slot(r, _Kind.activity, day, r['title'], () => w.details(r)),
        for (final r in shifts)
          if (onDay(r, day))
            _Slot(
              r,
              _Kind.standby,
              day,
              w.project(r['project']),
              () => w.shiftSheet(r),
            ),
      ];
      if (compact) {
        slots.sort((a, b) {
          int order(_Slot s) => s.row['allDay'] == true
              ? -1
              : s.row['start'] == null && (s.row['startTime'] ?? '').isEmpty
              ? 1440
              : s.span.$1;
          return order(a).compareTo(order(b));
        });
      }
      bool onGrid(_Slot s) => s.timed && (full || s.kind != _Kind.standby);
      final timed = compact ? const <_Slot>[] : slots.where(onGrid).toList();
      final other = compact
          ? const <_Slot>[]
          : slots.where((s) => !onGrid(s)).toList();
      final busy = {for (final s in slots) ...s.people};
      final ids = <String>{
        if (!compact && w.columns) ...[
          if (members.isNotEmpty)
            ...members
          else ...[
            for (final u in w.users)
              if (u['active'] == true && busy.contains(u['id'])) u['id'],
            ...busy,
            for (final u in w.users)
              if (u['active'] == true) u['id'],
          ],
        ],
      }.toList();
      final filtered =
          types.isNotEmpty ||
          w.calendarProject != null ||
          team && members.isNotEmpty;
      final c = Theme.of(context).colorScheme;
      final at = now(), today = DateUtils.isSameDay(at, day);
      final start = full || timed.isEmpty
          ? 0
          : timed.map((s) => s.span.$1).reduce(math.min);
      final end = full
          ? 1440
          : timed.isEmpty
          ? 0
          : timed.map((s) => s.span.$2).reduce(math.max);
      final minuteNow = at.hour * 60 + at.minute;
      double y(int minute) => (minute - start) * scale / 60;
      gridHeight = y(end) + 72;
      final ticks = [
        start,
        for (int m = (start ~/ 60 + 1) * 60; m < end; m += 60)
          if (y(m) >= 48 && y(end) - y(m) >= 36) m,
      ];
      final groups = [
        if (ids.isEmpty)
          timed
        else
          for (final id in ids)
            timed.where((s) => s.people.contains(id)).toList(),
      ];
      final lanes = [
        for (final group in groups)
          timelineLanes([
            for (final s in group)
              (
                s.span.$1,
                math.max(s.span.$2, s.span.$1 + (48 * 60 / scale).ceil()),
              ),
          ]),
      ];
      return LayoutBuilder(
        builder: (context, bounds) {
          final width = bounds.maxWidth - 96;
          final widths = [
            for (final group in lanes)
              math.max(
                ids.isEmpty ? width : math.max(176.0, width / ids.length),
                group.fold<int>(1, (a, b) => math.max(a, b.count)) * 116.0,
              ),
          ];
          final gridWidth = widths.reduce((a, b) => a + b);
          final x = [0.0];
          for (final v in widths) {
            x.add(x.last + v);
          }
          return RefreshIndicator(
            onRefresh: w.load,
            child: CustomScrollView(
              controller: vertical,
              physics: const AlwaysScrollableScrollPhysics(),
              slivers: [
                SliverToBoxAdapter(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 8,
                        ),
                        child: Row(
                          children: [
                            const SizedBox(
                              width: 52,
                              height: 48,
                              child: _Orbi('orbi-clock'),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: FittedBox(
                                alignment: Alignment.centerLeft,
                                fit: BoxFit.scaleDown,
                                child: Text('Timeline', style: _homeText(24)),
                              ),
                            ),
                            if (!visitsOnly)
                              IconButton(
                                tooltip: agenda
                                    ? 'Show hourly grid'
                                    : 'Show compact agenda',
                                icon: Icon(
                                  agenda
                                      ? Icons.calendar_view_day_outlined
                                      : Icons.view_agenda_outlined,
                                ),
                                onPressed: () =>
                                    setState(() => agenda = !agenda),
                              ),
                            if (!today)
                              TextButton(
                                onPressed: () => w.pickAgenda(now()),
                                child: const Text('Today'),
                              ),
                            IconButton(
                              tooltip: 'Timeline filters',
                              style: IconButton.styleFrom(
                                backgroundColor: c.primary.withValues(
                                  alpha: .09,
                                ),
                                foregroundColor: c.primary,
                                minimumSize: const Size.square(48),
                              ),
                              onPressed: filters,
                              icon: Badge(
                                isLabelVisible: filtered,
                                child: const PhosphorIcon(
                                  PhosphorIconsDuotone.funnel,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      GestureDetector(
                        onVerticalDragStart: (_) => drag = 0,
                        onVerticalDragUpdate: (d) => drag += d.delta.dy,
                        onVerticalDragEnd: (d) {
                          if (drag.abs() > 16) {
                            w.month = drag > 0;
                            w.timelineView();
                          }
                        },
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 16),
                          child: AgendaCalendar(
                            day: day,
                            month: w.month,
                            events: events.followedBy(onsite),
                            shifts: shifts,
                            pick: w.pickAgenda,
                            toggle: () {
                              w.month = !w.month;
                              w.timelineView();
                            },
                          ),
                        ),
                      ),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                        child: _Segment.tabs(
                          const ['Mine', 'Workspace', 'Onsite'],
                          w.calendarScope,
                          (scope) => w.timelineView(scope: scope),
                        ),
                      ),
                      if (filtered)
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 16),
                          child: Wrap(
                            spacing: 8,
                            children: [
                              if (w.calendarProject != null)
                                InputChip(
                                  label: Text(w.project(w.calendarProject)),
                                  onDeleted: () {
                                    w.calendarProject = null;
                                    w.timelineView();
                                  },
                                ),
                              for (final type in types)
                                InputChip(
                                  label: Text(type),
                                  onDeleted: () {
                                    types.remove(type);
                                    w.timelineView();
                                  },
                                ),
                              if (team)
                                for (final id in members)
                                  InputChip(
                                    label: Text(w.name(id)),
                                    onDeleted: () {
                                      members.remove(id);
                                      w.timelineView();
                                    },
                                  ),
                            ],
                          ),
                        ),
                      if (snapshot.connectionState == ConnectionState.waiting)
                        const LinearProgressIndicator(minHeight: 2),
                      if (snapshot.hasError)
                        ListTile(
                          title: const Text('Activities unavailable'),
                          trailing: TextButton(
                            onPressed: () => setState(() => daily = fetch()),
                            child: const Text('Retry'),
                          ),
                        ),
                      if (!compact && other.isNotEmpty)
                        SingleChildScrollView(
                          scrollDirection: Axis.horizontal,
                          padding: const EdgeInsets.fromLTRB(16, 0, 8, 12),
                          child: Row(
                            children: [
                              for (final s in other)
                                Padding(
                                  padding: const EdgeInsets.only(right: 8),
                                  child: ActionChip(
                                    onPressed: s.open,
                                    avatar: Icon(
                                      s.kind == _Kind.standby
                                          ? Icons.shield_outlined
                                          : Icons.schedule_rounded,
                                      color: c.primary,
                                      size: 18,
                                    ),
                                    label: ConstrainedBox(
                                      constraints: BoxConstraints(
                                        maxWidth: math.min(
                                          240.0,
                                          bounds.maxWidth - 112,
                                        ),
                                      ),
                                      child: Text(
                                        '${s.when} · ${s.title}${team ? '\n${s.people.map(w.name).join(', ')}' : ''}',
                                        maxLines: team ? 2 : 1,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      for (final s in slots)
                        if (s.row['organizer'] != null &&
                            (w.schedule.any((r) => conflictsWith(s.row, r)) ||
                                w.availability.any(
                                  (r) => conflictsWith(s.row, r),
                                )))
                          ListTile(
                            leading: PhosphorIcon(
                              PhosphorIconsDuotone.warningCircle,
                              color: c.error,
                            ),
                            title: Text('Conflict · ${s.title}'),
                            onTap: s.open,
                          ),
                    ],
                  ),
                ),
                if (compact)
                  SliverPadding(
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 86),
                    sliver: slots.isEmpty
                        ? SliverToBoxAdapter(
                            child: Padding(
                              padding: const EdgeInsets.symmetric(vertical: 24),
                              child: Text(
                                snapshot.connectionState ==
                                        ConnectionState.waiting
                                    ? 'Loading…'
                                    : visitsOnly
                                    ? 'No onsite visits for this day.'
                                    : 'No entries for this day.',
                                textAlign: TextAlign.center,
                              ),
                            ),
                          )
                        : SliverList.builder(
                            itemCount: slots.length,
                            itemBuilder: (_, i) =>
                                _AgendaSlot(slots[i], w, team),
                          ),
                  )
                else ...[
                  pinnedToolbar(
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                      child: Material(
                        color: c.surface,
                        borderRadius: const BorderRadius.vertical(
                          top: Radius.circular(20),
                        ),
                        clipBehavior: Clip.antiAlias,
                        child: Column(
                          children: [
                            Padding(
                              padding: const EdgeInsets.only(left: 4),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: team
                                        ? Tooltip(
                                            message: w.columns
                                                ? 'Combined view'
                                                : 'Member columns',
                                            child: TextButton.icon(
                                              onPressed: () => w.timelineView(
                                                members: !w.columns,
                                              ),
                                              style: TextButton.styleFrom(
                                                alignment: Alignment.centerLeft,
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                      horizontal: 8,
                                                    ),
                                              ),
                                              icon: PhosphorIcon(
                                                w.columns
                                                    ? PhosphorIconsDuotone
                                                          .columns
                                                    : PhosphorIconsDuotone.rows,
                                                size: 18,
                                              ),
                                              label: FittedBox(
                                                fit: BoxFit.scaleDown,
                                                child: Column(
                                                  crossAxisAlignment:
                                                      CrossAxisAlignment.start,
                                                  children: [
                                                    Text(
                                                      w.columns
                                                          ? 'Members'
                                                          : 'Combined',
                                                      style: _homeText(15),
                                                    ),
                                                    Text(
                                                      DateFormat('EEE, d MMM')
                                                          .format(day),
                                                      style: _homeText(
                                                        12,
                                                        color:
                                                            c.onSurfaceVariant,
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                              ),
                                            ),
                                          )
                                        : Padding(
                                            padding: const EdgeInsets.only(
                                              left: 12,
                                            ),
                                            child: Text(
                                              DateFormat('EEE d MMM')
                                                  .format(day),
                                              style: _homeText(15),
                                            ),
                                          ),
                                  ),
                                  TextButton(
                                    onPressed: () =>
                                        setState(() => full = !full),
                                    child: Text(full ? 'Fit day' : '24 h'),
                                  ),
                                  IconButton(
                                    tooltip: 'Zoom out',
                                    onPressed: end > start && scale > 72
                                        ? () => zoom(scale - 24)
                                        : null,
                                    icon: const PhosphorIcon(
                                      PhosphorIconsBold.minus,
                                      size: 18,
                                    ),
                                  ),
                                  IconButton(
                                    tooltip: 'Zoom in',
                                    onPressed: end > start && scale < 216
                                        ? () => zoom(scale + 24)
                                        : null,
                                    icon: const PhosphorIcon(
                                      PhosphorIconsBold.plus,
                                      size: 18,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            if (ids.isNotEmpty && end > start)
                              Padding(
                                padding: const EdgeInsets.only(
                                  left: 56,
                                  right: 8,
                                ),
                                child: SizedBox(
                                  height: 48,
                                  child: GestureDetector(
                                    onHorizontalDragUpdate: (d) {
                                      if (horizontal.hasClients) {
                                        horizontal.jumpTo(
                                          (horizontal.offset - d.delta.dx)
                                              .clamp(
                                                0.0,
                                                horizontal
                                                    .position
                                                    .maxScrollExtent,
                                              ),
                                        );
                                      }
                                    },
                                    child: AnimatedBuilder(
                                      animation: horizontal,
                                      builder: (_, child) => Stack(
                                        children: [
                                          Positioned(
                                            left: -(horizontal.hasClients
                                                ? math.min(
                                                    horizontal.offset,
                                                    math.max(
                                                      0.0,
                                                      gridWidth - width,
                                                    ),
                                                  )
                                                : 0.0),
                                            width: gridWidth,
                                            top: 0,
                                            bottom: 0,
                                            child: child!,
                                          ),
                                        ],
                                      ),
                                      child: Row(
                                        children: [
                                          for (final (i, id) in ids.indexed)
                                            SizedBox(
                                              key: ValueKey(id),
                                              width: widths[i],
                                              child: TextButton(
                                                style: TextButton.styleFrom(
                                                  foregroundColor: c.onSurface,
                                                  padding:
                                                      const EdgeInsets.symmetric(
                                                        horizontal: 8,
                                                      ),
                                                ),
                                                onPressed: () => w.timelineView(
                                                  focus:
                                                      members.length == 1 &&
                                                          members.contains(id)
                                                      ? ''
                                                      : id,
                                                ),
                                                child: Row(
                                                  children: [
                                                    w.face(id),
                                                    const SizedBox(width: 8),
                                                    Expanded(
                                                      child: Text(
                                                        w.name(id),
                                                        style: _homeText(14),
                                                        overflow: TextOverflow
                                                            .ellipsis,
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
                                ),
                              ),
                            Divider(
                              height: 1,
                              color: c.onSurface.withValues(alpha: .09),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                  if (end == start)
                    SliverToBoxAdapter(
                      child: Container(
                        margin: const EdgeInsets.symmetric(horizontal: 16),
                        decoration: BoxDecoration(
                          color: c.surface,
                          borderRadius: const BorderRadius.vertical(
                            bottom: Radius.circular(20),
                          ),
                        ),
                        padding: const EdgeInsets.all(24),
                        child: Text(
                          snapshot.connectionState == ConnectionState.waiting
                              ? 'Loading activities…'
                              : 'No timed entries. Tap + to plan an event.',
                          textAlign: TextAlign.center,
                          style: _homeText(15, color: c.onSurfaceVariant),
                        ),
                      ),
                    )
                  else
                    SliverToBoxAdapter(
                      child: Listener(
                        onPointerDown: (e) {
                          pointers[e.pointer] = e.localPosition;
                          distance = 0;
                        },
                        onPointerUp: (e) => pointers.remove(e.pointer),
                        onPointerCancel: (e) => pointers.remove(e.pointer),
                        onPointerMove: (e) {
                          pointers[e.pointer] = e.localPosition;
                          if (pointers.length != 2) return;
                          final a = pointers.values.first,
                              b = pointers.values.last;
                          final d = (a - b).distance;
                          if (distance > 12 && d > 12) {
                            zoom(
                              scale * d / distance,
                              focal:
                                  e.position.dy -
                                  (context.findRenderObject() as RenderBox)
                                      .localToGlobal(Offset.zero)
                                      .dy,
                            );
                          }
                          distance = d;
                        },
                        child: Container(
                          margin: const EdgeInsets.symmetric(horizontal: 16),
                          decoration: BoxDecoration(
                            color: c.surface,
                            borderRadius: const BorderRadius.vertical(
                              bottom: Radius.circular(20),
                            ),
                          ),
                          clipBehavior: Clip.antiAlias,
                          height: gridHeight,
                          child: Row(
                            children: [
                              SizedBox(
                                width: 56,
                                child: Stack(
                                  children: [
                                    for (final minute in ticks)
                                      Positioned(
                                        left: 0,
                                        right: 0,
                                        top: y(minute),
                                        child: TextButton(
                                          style: TextButton.styleFrom(
                                            padding: EdgeInsets.zero,
                                            foregroundColor: c.onSurfaceVariant,
                                          ),
                                          onPressed: () => create(minute),
                                          child: Text(
                                            _minuteLabel(minute),
                                            style: times.copyWith(fontSize: 12),
                                            semanticsLabel:
                                                'Add event at ${_minuteLabel(minute)}',
                                          ),
                                        ),
                                      ),
                                    Positioned(
                                      left: 0,
                                      right: 0,
                                      top: math.max(48.0, y(end) + 16),
                                      child: Text(
                                        _minuteLabel(end),
                                        textAlign: TextAlign.center,
                                        style: times.copyWith(
                                          fontSize: 12,
                                          color: c.onSurfaceVariant,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              Expanded(
                                child: Padding(
                                  padding: const EdgeInsets.only(top: 24),
                                  child: SingleChildScrollView(
                                    scrollDirection: Axis.horizontal,
                                    controller: horizontal,
                                    child: SizedBox(
                                      width: gridWidth,
                                      child: Stack(
                                        children: [
                                          Positioned.fill(
                                            bottom: 48,
                                            child: GestureDetector(
                                              behavior: HitTestBehavior.opaque,
                                              onTapUp: (d) {
                                                final minute =
                                                    start +
                                                    d.localPosition.dy *
                                                        60 /
                                                        scale;
                                                create(
                                                  math.max(
                                                    start,
                                                    minute ~/ 30 * 30,
                                                  ),
                                                );
                                              },
                                              child: CustomPaint(
                                                painter: _Grid(
                                                  scale,
                                                  start,
                                                  x,
                                                  c.onSurface.withValues(
                                                    alpha: .1,
                                                  ),
                                                ),
                                              ),
                                            ),
                                          ),
                                          for (final (g, group)
                                              in groups.indexed)
                                            for (final (i, s) in group.indexed)
                                              Positioned(
                                                key: ValueKey((
                                                  s.kind,
                                                  s.row['id'],
                                                  ids.isEmpty ? null : ids[g],
                                                )),
                                                left:
                                                    2 +
                                                    x[g] +
                                                    widths[g] *
                                                        lanes[g][i].lane /
                                                        lanes[g][i].count,
                                                width:
                                                    widths[g] /
                                                        lanes[g][i].count -
                                                    4,
                                                top: y(s.span.$1),
                                                height: math.max(
                                                  48.0,
                                                  (s.span.$2 - s.span.$1) *
                                                          scale /
                                                          60 -
                                                      4,
                                                ),
                                                child: _TimeBlock(s, w, day),
                                              ),
                                          if (today &&
                                              minuteNow >= start &&
                                              minuteNow < end)
                                            Positioned(
                                              top: y(minuteNow),
                                              left: 0,
                                              right: 0,
                                              child: IgnorePointer(
                                                child: Row(
                                                  children: [
                                                    CircleAvatar(
                                                      radius: 4,
                                                      backgroundColor: c.error,
                                                    ),
                                                    Expanded(
                                                      child: Container(
                                                        height: 2,
                                                        color: c.error,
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
                                ),
                              ),
                              const SizedBox(width: 8),
                            ],
                          ),
                        ),
                      ),
                    ),
                ],
                const SliverToBoxAdapter(
                  child: SafeArea(top: false, child: SizedBox(height: 32)),
                ),
              ],
            ),
          );
        },
      );
    },
  );
  Widget pinnedToolbar(Widget toolbar) => SliverLayoutBuilder(
    builder: (_, constraints) => PinnedHeaderSliver(
      child: Stack(
        children: [
          // Mask the scrolling grid under the rounded corners, including on a partial swipe.
          if (constraints.scrollOffset > 0)
            Positioned(
              left: 0,
              right: 0,
              top: 0,
              height: 32,
              child: ClipRect(
                child: OverflowBox(
                  alignment: Alignment.topCenter,
                  minHeight: 184,
                  maxHeight: 184,
                  child: w.followPage(
                    (p) =>
                        CustomPaint(size: Size.infinite, painter: w.skyAt(p)),
                  ),
                ),
              ),
            ),
          toolbar,
        ],
      ),
    ),
  );

  void create(int minute) => w.editEvent(
    null,
    tz.TZDateTime(
      tz.local,
      widget.day.year,
      widget.day.month,
      widget.day.day,
      minute ~/ 60,
      minute % 60,
    ),
  );
}

String _minuteLabel(int value) =>
    '${(value ~/ 60).toString().padLeft(2, '0')}:${(value % 60).toString().padLeft(2, '0')}';

class _Grid extends CustomPainter {
  _Grid(this.scale, this.start, this.columns, this.color);
  final double scale;
  final int start;
  final List<double> columns;
  final Color color;
  @override
  void paint(Canvas canvas, Size size) {
    final p = Paint()..color = color;
    for (int m = ((start + 29) ~/ 30) * 30; ; m += 30) {
      final y = (m - start) * scale / 60;
      if (y >= size.height) break;
      if (m % 60 == 0) {
        canvas.drawLine(Offset(0, y), Offset(size.width, y), p);
      } else {
        for (double x = 0; x < size.width; x += 8) {
          canvas.drawLine(Offset(x, y), Offset(x + 4, y), p);
        }
      }
    }
    canvas.drawLine(Offset(0, size.height), Offset(size.width, size.height), p);
    for (final x in columns) {
      canvas.drawLine(Offset(x, 0), Offset(x, size.height), p);
    }
  }

  @override
  bool shouldRepaint(_Grid old) =>
      old.start != start ||
      old.scale != scale ||
      old.columns != columns ||
      old.color != color;
}

class _AgendaSlot extends StatelessWidget {
  const _AgendaSlot(this.slot, this.work, this.team);
  final _Slot slot;
  final _WorkspaceState work;
  final bool team;

  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    final r = slot.row;
    final onsite = slot.kind == _Kind.onsite;
    final accent = _entryAccent(c, r, slot.kind);
    final fields = onsite ? work.dutyFields(r) : <String>{};
    if (fields.length > 1) fields.remove(r['type'] ?? r['status']);
    final place = fields.firstOrNull;
    final span = slot.timed
        ? '${_minuteLabel(slot.span.$1)} – ${_minuteLabel(slot.span.$2)}'
        : slot.when;
    final phase = onsite ? work.dutyPhase([r], now()) : '';
    final meta = <String>{
      if (onsite) ...fields.skip(1),
      if (!onsite && r['project'] != null) work.project(r['project']),
      if (!onsite && slot.kind == _Kind.activity && r['category'] != null)
        r['category'],
    }..removeAll([slot.title, r['title'] ?? '']);
    final showCrew = onsite || team && slot.people.isNotEmpty;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Material(
        color: Color.alphaBlend(accent.withValues(alpha: .085), c.surface),
        borderRadius: BorderRadius.circular(14),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: slot.open,
          child: CustomPaint(
            painter: _EntryEdge(accent, onsite || slot.kind == _Kind.event),
            child: Padding(
              padding: EdgeInsets.fromLTRB(18, 10, 12, showCrew ? 2 : 10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      PhosphorIcon(slot.kind.icon, size: 16, color: accent),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          '$span · ${onsite ? phase : slot.kind.label}',
                          style: times.copyWith(
                            fontWeight: FontWeight.w600,
                            fontSize: 12,
                            color: accent,
                          ),
                        ),
                      ),
                      Icon(
                        Icons.chevron_right,
                        size: 18,
                        color: c.onSurfaceVariant,
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    place ?? slot.title,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: _homeText(16),
                  ),
                  if (onsite &&
                      slot.title != place &&
                      slot.title != r['type'] &&
                      slot.title != r['status'])
                    Text(
                      slot.title,
                      style: _homeText(13, color: c.onSurfaceVariant),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                  if (meta.isNotEmpty)
                    Text(
                      meta.join(' · '),
                      style: _homeText(12, color: c.onSurfaceVariant),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  if (showCrew)
                    Row(
                      children: [
                        _Crew(work, slot.people, showSolo: true),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(
                            slot.people.length == 1
                                ? work.name(slot.people.first)
                                : '${slot.people.length} ${onsite ? 'engineers' : 'members'}',
                            style: _homeText(12, color: c.onSurfaceVariant),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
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
    );
  }
}

class _TimeBlock extends StatelessWidget {
  const _TimeBlock(this.slot, this.work, this.day);
  final _Slot slot;
  final _WorkspaceState work;
  final DateTime day;
  @override
  Widget build(BuildContext context) {
    final at = now();
    final past =
        dateKey(day).compareTo(dateKey(at)) < 0 ||
        DateUtils.isSameDay(day, at) &&
            slot.span.$2 <= at.hour * 60 + at.minute;
    final names = slot.people.map(work.name).toList();
    final c = Theme.of(context).colorScheme;
    final dark = c.brightness == Brightness.dark;
    final accent = _entryAccent(c, slot.row, slot.kind);
    final scheduled = slot.kind == _Kind.event || slot.kind == _Kind.onsite;
    final tint = Color.alphaBlend(
      accent.withValues(
        alpha: past
            ? .07
            : dark
            ? .16
            : .11,
      ),
      c.surface,
    );
    return Semantics(
      button: true,
      label:
          '${slot.kind.label}, ${slot.title}, ${slot.when}, ${names.join(', ')}',
      child: Material(
        color: tint,
        borderRadius: BorderRadius.circular(12),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: slot.open,
          child: CustomPaint(
            painter: _EntryEdge(
              accent.withValues(alpha: past ? .65 : 1),
              scheduled,
            ),
            child: Padding(
              padding: EdgeInsets.fromLTRB(scheduled ? 12 : 9, 5, 6, 5),
              child: LayoutBuilder(
                builder: (context, b) {
                  final line = MediaQuery.textScalerOf(context).scale(15) * 1.2;
                  final showPeople =
                      !work.columns &&
                      work.teamCalendar &&
                      names.isNotEmpty &&
                      b.maxHeight >= line * 2 + 36;
                  final showTime = b.maxHeight >= line * 2;
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisAlignment: b.maxHeight < line * 3
                        ? MainAxisAlignment.center
                        : MainAxisAlignment.start,
                    children: [
                      if (showTime) ...[
                        Row(
                          children: [
                            PhosphorIcon(
                              slot.kind.icon,
                              color: accent,
                              size: 14,
                            ),
                            const SizedBox(width: 4),
                            Expanded(
                              child: FittedBox(
                                alignment: Alignment.centerLeft,
                                fit: BoxFit.scaleDown,
                                child: Text(
                                  b.maxWidth > 192
                                      ? '${slot.kind.label} · ${slot.when}'
                                      : slot.when,
                                  style: times.copyWith(
                                    fontSize: 12,
                                    height: 1.1,
                                    fontWeight: FontWeight.w600,
                                    color: accent,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                        SizedBox(height: b.maxHeight >= line * 3 ? 6 : 2),
                      ],
                      Flexible(
                        child: Text(
                          slot.title,
                          maxLines:
                              b.maxHeight >= line * 3 + (showPeople ? 36 : 6)
                              ? 2
                              : 1,
                          overflow: TextOverflow.ellipsis,
                          style: _homeText(
                            15,
                            color: c.onSurface,
                          ).copyWith(fontWeight: FontWeight.w600),
                        ),
                      ),
                      if (showPeople) ...[
                        const SizedBox(height: 6),
                        Row(
                          children: [
                            SizedBox.square(
                              dimension: 22,
                              child: work.face(slot.people.first),
                            ),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Text(
                                names.length == 1
                                    ? names.first
                                    : '${names.first} +${names.length - 1}',
                                style: _homeText(12, color: c.onSurfaceVariant),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ],
                  );
                },
              ),
            ),
          ),
        ),
      ),
    );
  }
}
