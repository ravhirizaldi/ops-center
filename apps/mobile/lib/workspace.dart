part of 'main.dart';

class Workspace extends StatefulWidget {
  const Workspace({super.key, required this.logout});
  final VoidCallback logout;
  @override
  State<Workspace> createState() => _WorkspaceState();
}

class _WorkspaceState extends State<Workspace> {
  DateTime? logDay, agendaDay;
  String taskFilter = 'Open';
  bool teamTasks = false,
      searchingTasks = false,
      teamDuty = true,
      teamCalendar = false,
      hourly = false;
  String? calendarProject, pendingAction;
  int unread = 0;
  void updateUnread(int count) {
    if (mounted) setState(() => unread = count);
  }

  Map<String, String> alertFilters = {};
  List<RowData> roster = [], availability = [];
  List<RowData>? recovered;
  bool get admin => me['role'] == 'Administrator';
  bool canEditTask(RowData r) =>
      admin ||
      r['assignee'] == me['id'] ||
      r['creator'] == me['id'] ||
      r['collaborators'].contains(me['id']) ||
      projects.any((p) => p['id'] == r['project'] && p['owner'] == me['id']);
  int tab = 0, count = 0, page = 1;
  bool history = false,
      month = true,
      events = false,
      loading = false,
      more = false,
      ready = false;
  String query = '', date = '';
  String? error, openId;
  RowData me = {}, settings = {}, report = {}, device = {};
  Future<Uint8List?>? workspaceLogo;
  List<RowData> activities = [],
      alerts = [],
      tasks = [],
      projectTasks = [],
      shifts = [],
      schedule = [],
      projects = [],
      users = [];
  DateTime? synced;
  _ScreenTimer? timer;
  Timer? quietTimer;
  @override
  void initState() {
    super.initState();
    load();
    timer = _ScreenTimer(const Duration(seconds: 30), (_) {
      health();
      if (tab == 1 || date != dateKey(logDay ?? now())) {
        load(onlyAlerts: date == dateKey(logDay ?? now()));
      }
    });
  }

  @override
  void dispose() {
    timer?.cancel();
    quietTimer?.cancel();
    super.dispose();
  }

  Future<void> health() async {
    if (WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed) {
      return;
    }
    final info = await native.invokeMapMethod<String, dynamic>('health');
    if (!mounted) return;
    setState(() => device = info ?? {});
    quietTimer?.cancel();
    if (silenced.isNotEmpty) {
      quietTimer = Timer(const Duration(seconds: 2), health);
    }
    if (mounted &&
        info?['notifications'] == true &&
        (info?['lastSync'] ?? 0) == 0) {
      await Future<void>.delayed(const Duration(seconds: 3));
      if (!mounted ||
          WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed) {
        return;
      }
      final updated = await native.invokeMapMethod<String, dynamic>('health');
      if (mounted) setState(() => device = updated ?? {});
    }
  }

  String get silenced => device['silenced'] ?? '';

  Future<List<RowData>> records(String kind) async {
    final rows = <RowData>[];
    for (var n = 1; ; n++) {
      final result = await api('$kind?limit=250&page=$n&order=asc');
      rows.addAll((result['items'] as List).cast<RowData>());
      if (result['more'] != true) return rows;
    }
  }

  Future<void> readDay(DateTime selected) async {
    final day = dateKey(selected);
    final daily = <RowData>[];
    String cursor = '';
    do {
      final data = await api(
        'daily?from=$day&to=$day&member=${me['id']}&limit=250$cursor',
      );
      daily.addAll((data['items'] as List).cast<RowData>());
      cursor = data['before'] == null ? '' : '&before=${data['before']}';
    } while (cursor.isNotEmpty);
    final reports = await api('day-reports?date=$day') as List;
    report = reports.firstWhere((x) => x['member'] == me['id']);
    date = day;
    activities = daily..sort(by('startTime'));
  }

  Future<void> selectDay(DateTime selected) async {
    if (loading || dateKey(selected) == date || selected.isAfter(now())) return;
    setState(() {
      loading = true;
      error = null;
    });
    try {
      await readDay(selected);
      logDay = dateKey(selected) == dateKey(now()) ? null : selected;
    } catch (e) {
      error = message(e);
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> load({bool onlyAlerts = false}) async {
    if (loading) return;
    setState(() {
      loading = true;
      error = null;
    });
    try {
      if (!onlyAlerts || !ready) {
        final session = await api('me');
        me = session['me'];
        final RowData nextSettings = session['settings'];
        final String? logo = nextSettings['logo'];
        if (settings['logo'] != logo || workspaceLogo == null) {
          workspaceLogo = logo == null || logo.isEmpty
              ? null
              : native
                    .invokeMethod<Uint8List>('image', {'id': logo})
                    .catchError((Object _) {
                      if (settings['logo'] == logo) workspaceLogo = null;
                      return null;
                    });
        }
        settings = nextSettings;
        tz.setLocalLocation(tz.getLocation(settings['timezone']));
        final results = await Future.wait(
          [
            'projects',
            'users',
            'schedules',
            'standby',
            'tasks',
            'availability',
          ].map(records),
        );
        await readDay(logDay ?? now());
        projects = results[0];
        users = results[1];
        schedule =
            results[2]
                .where((r) => !r['archived'] && r['status'] != 'Cancelled')
                .toList()
              ..sort(by('start'));
        roster = results[3].where((r) => !r['archived']).toList()
          ..sort(by('start'));
        shifts = roster
            .where((r) => r['member'] == me['id'] || r['backup'] == me['id'])
            .toList();
        availability = results[5].where((r) => !r['archived']).toList();
        projectTasks =
            results[4]
                .where((r) => !r['archived'] && r['status'] != 'Cancelled')
                .toList()
              ..sort(by('end'));
        tasks =
            projectTasks
                .where(
                  (r) =>
                      r['assignee'] == me['id'] ||
                      r['collaborators'].contains(me['id']),
                )
                .toList()
              ..sort(by('end'));
        synced = now();
        ready = true;
      }
      count = (await api('alerts?view=count'))['count'];
      final filters = alertFilters.entries
          .map((e) => '&${e.key}=${Uri.encodeQueryComponent(e.value)}')
          .join();
      final batch = await api(
        'alerts?view=${history ? 'history' : 'active'}&page=$page&limit=10$filters',
      );
      alerts = (batch['items'] as List).cast<RowData>();
      more = batch['more'];
      if (count > 0 || !onlyAlerts) recovered = null;
      if (tab == 1 &&
          !history &&
          count == 0 &&
          alerts.isEmpty &&
          alertFilters.isEmpty &&
          recovered == null) {
        final recent = await api('alerts?view=history&limit=3');
        recovered = (recent['items'] as List).cast<RowData>();
      }
      if (!onlyAlerts) {
        unread = (await api('notifications?view=count'))['unread'] ?? 0;
      }
    } catch (e) {
      error = message(e);
    } finally {
      if (mounted) setState(() => loading = false);
      if (mounted && ready && pendingAction != null) {
        quickAction(pendingAction!);
      }
    }
  }

  void quickAction(String action) {
    if (!ready) {
      pendingAction = action;
      return;
    }
    pendingAction = null;
    if (ModalRoute.of(context)?.isCurrent != true) {
      notify(context, 'Finish the open screen before using a shortcut.');
      return;
    }
    switch (action) {
      case 'task':
        editTask();
      case 'event':
        editEvent(null, now());
      case 'activity':
        add(today: true);
      case 'inbox':
        discover('Inbox');
      case 'pager':
        pager();
    }
  }

  Future<void> editTask([RowData? row]) async {
    final saved = await Navigator.push(
      context,
      workPage<RowData>(_TaskEditor(this, row)),
    );
    if (!mounted || saved == null) return;
    setState(() {
      tab = 2;
      searchingTasks = false;
      query = '';
      taskFilter = saved['status'] == 'Done' ? 'Done' : 'Open';
      teamTasks =
          saved['assignee'] != me['id'] &&
          !saved['collaborators'].contains(me['id']);
    });
    notify(
      context,
      row == null ? 'Task created' : 'Task updated',
      kind: Notice.success,
    );
    await load();
  }

  Comparator<RowData> by(String key) =>
      (a, b) => a[key].toString().compareTo(b[key].toString());
  String project(dynamic id) =>
      projects.where((r) => r['id'] == id).firstOrNull?['name'] ?? 'General';
  String name(dynamic id) =>
      users.where((r) => r['id'] == id).firstOrNull?['name'] ?? 'Unassigned';
  Future<void> incident(String id) async {
    if (openId == id) return;
    openId = id;
    await Navigator.push(
      context,
      workPage<void>(Incident(id: id, project: project, name: name)),
    );
    openId = null;
    if (mounted) {
      health();
      load(onlyAlerts: true);
    }
  }

  DateTime get selectedDay => (tab == 4 ? agendaDay : logDay) ?? now();
  bool get canAdd => ready && (tab == 0 || tab == 4);

  Future<void> chooseAdd() async {
    FocusScope.of(context).unfocus();
    final choice = await workSheet<String>(
      context,
      DateFormat('EEE, d MMM').format(selectedDay),
      PhosphorIconsDuotone.plus,
      (c) => Row(
        children: [
          for (final (label, art, tint) in const [
            ('Activity', 'field-notes', _butter),
            ('Event', 'day-off', _sky),
          ])
            Expanded(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: Material(
                  color: _pageColor(c, tint),
                  borderRadius: BorderRadius.circular(20),
                  clipBehavior: Clip.antiAlias,
                  child: InkWell(
                    onTap: () => Navigator.pop(c, label.toLowerCase()),
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(8, 16, 8, 16),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          _art(art, height: 84),
                          const SizedBox(height: 8),
                          Text(label, style: _display(18)),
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
    if (!mounted || choice == null) return;
    if (choice == 'activity') return add();
    await editEvent();
  }

  Future<void> editEvent([RowData? event, DateTime? dayOverride]) async {
    final saved = await Navigator.push(
      context,
      workPage<RowData>(
        EventForm(
          day: dayOverride ?? selectedDay,
          initialTime: dayOverride,
          commitments: schedule.followedBy(availability),
          me: me,
          users: users,
          projects: projects,
          tasks: projectTasks,
          event: event,
        ),
      ),
    );
    if (!mounted || saved == null) return;
    final day = local(saved['start']);
    setState(() {
      agendaDay = DateUtils.isSameDay(day, now()) ? null : day;
      calendarProject = null;
      if (!attends(saved) || (tab == 0 && events)) {
        tab = 0;
        events = true;
      } else {
        tab = 4;
      }
      query = '';
    });
    notify(
      context,
      event == null ? 'Event created' : 'Event updated',
      kind: Notice.success,
    );
    await load();
  }

  Future<void> add({
    RowData? task,
    RowData? event,
    RowData? activity,
    bool today = false,
  }) async {
    var day = task != null || today ? now() : selectedDay;
    if (event != null && !onDay(event, day)) day = local(event['start']);
    if (day.isAfter(now())) day = now();
    final saved = await Navigator.push<String>(
      context,
      workPage<String>(
        ActivityForm(
          day: activity?['date'] ?? dateKey(day),
          activity: activity,
          member: me['id'],
          admin: me['role'] == 'Administrator',
          settings: settings,
          projects: projects,
          tasks: projectTasks,
          events: myEvents.toList(),
          task: task,
          event: event,
        ),
      ),
    );
    if (!mounted || saved == null) return;
    setState(() {
      logDay = saved == dateKey(now()) ? null : DateTime.parse(saved);
      events = false;
      query = '';
      tab = 0;
    });
    notify(context, 'Activity saved', kind: Notice.success);
    await load();
  }

  Future<void> submit() async {
    final oldReport = report;
    final ok = await workSheet<bool>(
      context,
      'Submit daily report?',
      PhosphorIconsDuotone.fileText,
      (c) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            '${oldReport['date']} · ${oldReport['count']} activities\nCorrections will reopen this report.',
          ),
          const SizedBox(height: 24),
          FilledButton(
            onPressed: () => Navigator.pop(c, true),
            child: const Text('Submit'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(c),
            child: const Text('Cancel'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await api(
        'day-reports?date=${oldReport['date']}',
        method: 'POST',
        body: {
          'action': 'submit',
          'member': me['id'],
          'version': oldReport['version'],
        },
      );
      if (mounted) await load();
    } catch (e) {
      if (mounted) notify(context, message(e), kind: Notice.error);
    }
  }

  Future<void> pager() async {
    await Navigator.push(context, workPage<void>(const PagerHealth()));
    if (mounted) health();
  }

  Widget heading(String text) => Padding(
    padding: const EdgeInsets.fromLTRB(2, 16, 2, 8),
    child: Text(text, style: _display(24)),
  );
  ColorScheme get colors => Theme.of(context).colorScheme;
  Widget empty(String text) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 16),
    child: Column(
      children: [
        if (tab == 4) _art('orbi-rest', width: 140),
        const SizedBox(height: 8),
        Text(
          text,
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontWeight: FontWeight.w600,
            fontSize: 16,
            letterSpacing: -.35,
          ),
        ),
        if (tab == 0 && !events || tab == 4) ...[
          const SizedBox(height: 8),
          Text(
            tab == 4 ? 'Tap + to plan an event.' : 'Tap + to log an activity.',
            style: TextStyle(color: colors.onSurfaceVariant),
          ),
        ],
      ],
    ),
  );
  Widget tile(
    PhosphorDuotoneIconData icon,
    String title,
    String meta, {
    VoidCallback? tap,
  }) {
    final colors = Theme.of(context).colorScheme;
    return Panel(
      Row(
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: colors.primary.withValues(alpha: .09),
              borderRadius: BorderRadius.circular(14),
            ),
            child: PhosphorIcon(icon, size: 21, color: colors.primary),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w500,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  meta,
                  style: times.copyWith(
                    color: colors.onSurfaceVariant,
                    height: 1.45,
                  ),
                ),
              ],
            ),
          ),
          if (tap != null)
            PhosphorIcon(
              PhosphorIconsBold.caretRight,
              size: 18,
              color: colors.onSurfaceVariant,
            ),
        ],
      ),
      tap: tap,
    );
  }

  Widget switcher(String a, String b, bool value, ValueChanged<bool>? change) =>
      DecoratedBox(
        decoration: BoxDecoration(
          border: tab == 4
              ? null
              : Border(bottom: BorderSide(color: colors.outlineVariant)),
        ),
        child: Stack(
          alignment: Alignment.bottomCenter,
          children: [
            AnimatedAlign(
              duration: motion(context),
              curve: Curves.easeOutCubic,
              alignment: value ? Alignment.centerRight : Alignment.centerLeft,
              child: FractionallySizedBox(
                widthFactor: .5,
                child: Container(
                  margin: const EdgeInsets.symmetric(horizontal: 16),
                  height: 2,
                  decoration: BoxDecoration(
                    color: colors.primary,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
            ),
            Row(
              children: [
                for (final (i, label) in [a, b].indexed)
                  Expanded(
                    child: Semantics(
                      selected: value == (i == 1),
                      child: TextButton(
                        style: TextButton.styleFrom(
                          foregroundColor: value == (i == 1)
                              ? colors.primary
                              : colors.onSurfaceVariant,
                          disabledForegroundColor: colors.onSurfaceVariant,
                          padding: const EdgeInsets.symmetric(
                            vertical: 8,
                            horizontal: 4,
                          ),
                          textStyle: TextStyle(
                            fontSize: 14,
                            fontWeight: value == (i == 1)
                                ? FontWeight.w600
                                : FontWeight.w500,
                          ),
                        ),
                        onPressed: change == null
                            ? null
                            : () {
                                if (value == (i == 1)) return;
                                HapticFeedback.selectionClick();
                                change(i == 1);
                              },
                        child: Text(label, textAlign: TextAlign.center),
                      ),
                    ),
                  ),
              ],
            ),
          ],
        ),
      );

  Widget eventTile(RowData r) {
    final start = local(r['start']);
    final active = covers(r, now());
    final ink = active ? _recoveryColor(colors) : colors.primary;
    final journal =
        tab == 0 && !events && DateUtils.isSameDay(start, selectedDay);
    return Panel(
      Row(
        children: [
          if (!journal) ...[
            Container(
              width: 54,
              padding: const EdgeInsets.symmetric(vertical: 8),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(17),
                color: _pageColor(context, _sky),
              ),
              child: Column(
                children: [
                  Text(
                    DateFormat('MMM').format(start),
                    style: TextStyle(
                      color: ink,
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    '${start.day}',
                    style: times.copyWith(
                      color: ink,
                      fontSize: 24,
                      height: 1.05,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 16),
          ],
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${active ? 'Now · ' : ''}${r['allDay'] == true ? 'All day' : '${clock(r['start'])} – ${DateUtils.isSameDay(start, local(r['end'])) ? clock(r['end']) : stamp(r['end'])}'}',
                  style: times.copyWith(
                    fontWeight: FontWeight.w600,
                    color: ink,
                    fontSize: 14,
                  ),
                ),
                const SizedBox(height: 4),
                Text(r['title'], style: _display(18)),
                const SizedBox(height: 4),
                Text(
                  '${r['type']} · ${project(r['project'])}',
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: colors.onSurfaceVariant),
                ),
              ],
            ),
          ),
          SizedBox(
            width: 24,
            child: const Align(
              alignment: Alignment.centerRight,
              child: PhosphorIcon(PhosphorIconsBold.caretRight, size: 18),
            ),
          ),
        ],
      ),
      tap: () => details(r, event: true),
    );
  }

  Widget activityTile(RowData row) {
    final timed = (row['startTime'] ?? '').isNotEmpty;
    return InkWell(
      onTap: () => details(row),
      child: Padding(
        padding: const EdgeInsets.only(left: 2, right: 8),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              width: MediaQuery.textScalerOf(context).scale(52).clamp(52, 88),
              child: Padding(
                padding: const EdgeInsets.only(top: 16),
                child: timed
                    ? Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            row['startTime'],
                            style: times.copyWith(
                              fontSize: 16,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            row['endTime'] ?? '',
                            style: times.copyWith(
                              fontSize: 12,
                              color: colors.onSurfaceVariant,
                            ),
                          ),
                        ],
                      )
                    : Align(
                        alignment: Alignment.centerLeft,
                        child: PhosphorIcon(
                          PhosphorIconsDuotone.notebook,
                          color: colors.primary,
                        ),
                      ),
              ),
            ),
            Expanded(
              child: Stack(
                children: [
                  Positioned(
                    left: 6,
                    top: 0,
                    bottom: 0,
                    child: VerticalDivider(
                      width: 1,
                      color: colors.outlineVariant,
                    ),
                  ),
                  Positioned(
                    left: 0,
                    top: 20,
                    child: Container(
                      width: 13,
                      height: 13,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: Theme.of(context).scaffoldBackgroundColor,
                        border: Border.all(color: colors.primary, width: 3),
                      ),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(24, 16, 0, 16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          row['title'],
                          style: const TextStyle(
                            fontSize: 16,
                            letterSpacing: -.4,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '${project(row['project'])} · ${row['category'] ?? 'Activity'}',
                          style: TextStyle(
                            color: colors.primary,
                            fontWeight: FontWeight.w500,
                            fontSize: 12,
                          ),
                        ),
                        if ((row['performed'] ?? '').isNotEmpty) ...[
                          const SizedBox(height: 8),
                          Text(
                            row['performed'],
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              height: 1.4,
                              color: colors.onSurfaceVariant,
                            ),
                          ),
                        ],
                        if ((row['status'] ?? '').isNotEmpty) ...[
                          const SizedBox(height: 8),
                          StatusTag(row['status']),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> previewTask(RowData task) => workSheet<void>(
    context,
    task['title'],
    PhosphorIconsDuotone.listChecks,
    (_) => _TaskPreview(this, task),
    scrollable: false,
  );

  Future<void> details(RowData r, {bool event = false}) async {
    final editable =
        admin || (event ? r['organizer'] : r['member']) == me['id'];
    final String category = (event ? r['type'] : r['category']) ?? '';
    Widget fact(PhosphorDuotoneIconData icon, String label) =>
        detailLine(icon, label, color: colors.onSurface);
    await workSheet<void>(
      context,
      r['title'],
      event ? PhosphorIconsDuotone.calendarDots : PhosphorIconsDuotone.notebook,
      (c) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: colors.surface,
              border: Border.all(color: colors.outlineVariant),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (category.isNotEmpty || (r['status'] ?? '').isNotEmpty) ...[
                  Wrap(
                    spacing: 16,
                    runSpacing: 8,
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      if (category.isNotEmpty)
                        Text(
                          category,
                          style: _display(18, color: colors.onSurface),
                        ),
                      if ((r['status'] ?? '').isNotEmpty)
                        StatusTag(r['status']),
                    ],
                  ),
                  const Divider(height: 24),
                ],
                fact(PhosphorIconsDuotone.folderOpen, project(r['project'])),
                const SizedBox(height: 8),
                if (event)
                  fact(
                    PhosphorIconsDuotone.clock,
                    '${r['allDay'] == true ? 'All day · ' : ''}${stamp(r['start'])} – ${stamp(r['end'])}',
                  ),
                if (!event)
                  fact(
                    PhosphorIconsDuotone.clock,
                    '${DateFormat('EEE, d MMM y').format(DateTime.parse(r['date'] ?? date))}${(r['startTime'] ?? '').isEmpty ? '' : ' · ${r['startTime']} – ${r['endTime']}'}',
                  ),
                if (event && r['organizer'] != null) ...[
                  const SizedBox(height: 8),
                  fact(
                    PhosphorIconsDuotone.userCircle,
                    'Organizer · ${name(r['organizer'])}',
                  ),
                ],
                if (event && (r['participants'] as List).isNotEmpty) ...[
                  const SizedBox(height: 8),
                  fact(
                    PhosphorIconsDuotone.users,
                    (r['participants'] as List).map(name).join(', '),
                  ),
                ],
                if (!event) ...[
                  const SizedBox(height: 8),
                  fact(
                    PhosphorIconsDuotone.briefcase,
                    [
                      if ((r['client'] ?? '') != '') r['client'],
                      r['source'],
                      if (r['workMode'] != 'Unspecified') r['workMode'],
                      if (r['chargeable'] == true) 'Chargeable',
                    ].whereType<String>().join(' · '),
                  ),
                ],
                if ((r['location'] ?? '').isNotEmpty) ...[
                  const SizedBox(height: 8),
                  fact(PhosphorIconsDuotone.mapPin, r['location']),
                ],
              ],
            ),
          ),
          for (final MapEntry(key: field, value: label) in const {
            'description': 'Description',
            'ticket': 'Ticket or reference',
            'request': 'Request',
            'performed': 'Work performed',
            'result': 'Result',
            'followUp': 'Follow-up',
            'minutes': 'Meeting notes',
          }.entries)
            if ((r[field] ?? '').toString().isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(label, style: _display(18)),
                    const SizedBox(height: 4),
                    SelectableText(
                      r[field].toString(),
                      style: const TextStyle(fontSize: 16, height: 1.5),
                    ),
                  ],
                ),
              ),
          if (r['required'] == true) const Text('Follow-up required'),
          for (final link in r['links'] ?? []) SelectableText(link),
          for (final link in r['meetingLinks'] ?? [])
            TextButton.icon(
              onPressed: () async {
                final uri = Uri.tryParse(link);
                if (uri != null &&
                    uri.scheme == 'https' &&
                    await launchUrl(
                      uri,
                      mode: LaunchMode.externalApplication,
                    )) {
                  return;
                }
                if (c.mounted) notify(c, 'Could not open the meeting link.');
              },
              icon: const PhosphorIcon(PhosphorIconsDuotone.videoCamera),
              label: const Text('Join meeting'),
            ),
          for (final f in r['files'] ?? []) _Attachment(f),
          if (event)
            SheetOption(
              'Discussion & files',
              PhosphorIconsDuotone.chatCircle,
              () {
                Navigator.pop(c);
                discussion('schedules', r, editable);
              },
            ),
          if (event && editable)
            SheetOption('Edit event', PhosphorIconsDuotone.notePencil, () {
              Navigator.pop(c);
              editEvent(r);
            }),
          if (!event && editable)
            SheetOption('Edit activity', PhosphorIconsDuotone.notePencil, () {
              Navigator.pop(c);
              add(activity: r);
            }),
          if (event &&
              attends(r) &&
              dateKey(local(r['start'])).compareTo(dateKey(now())) <= 0) ...[
            const SizedBox(height: 24),
            FilledButton.icon(
              icon: const PhosphorIcon(PhosphorIconsDuotone.notePencil),
              onPressed: () {
                Navigator.pop(c);
                add(event: r);
              },
              label: const Text('Log activity'),
            ),
          ],
        ],
      ),
    );
  }

  void discussion(String kind, RowData row, bool editable) {
    Navigator.push(
      context,
      workPage<void>(
        _Discussion(
          this,
          '$kind/${row['id']}',
          row['title'] ?? row['name'],
          editable && settings['enableUploads'] != false,
        ),
      ),
    );
  }

  bool attends(RowData r) => attendees(r).contains(me['id']);
  Iterable<RowData> get myEvents => schedule.where(attends);
  List<Widget> home() {
    final current = shifts.where((r) => covers(r, now())).firstOrNull;
    final minutes = report['duration'] as int;
    final day = DateTime.parse(date);
    final today = myEvents.where((r) => onDay(r, day)).toList();
    final open = tasks.where((t) => t['status'] != 'Done').length;
    final deadlines = tasks.where(
      (t) =>
          t['status'] != 'Done' &&
          t['end'].compareTo(dateKey(day.add(const Duration(days: 7)))) <= 0,
    );
    final due = tasks.where((t) => t['end'] == date);
    final done = due.where((t) => t['status'] == 'Done').length;
    return [
      _JournalWeek(
        day,
        loading
            ? null
            : (d) {
                HapticFeedback.selectionClick();
                if (events) {
                  setState(() {
                    events = false;
                    query = '';
                  });
                }
                selectDay(d);
              },
      ),
      if (loading)
        const LinearProgressIndicator(minHeight: 2)
      else
        const SizedBox(height: 2),
      switcher(
        'Activities · ${activities.length}',
        'All events',
        events,
        (s) => setState(() {
          events = s;
          query = '';
        }),
      ),
      if (events) ...[
        TextField(
          textInputAction: TextInputAction.search,
          decoration: const InputDecoration(
            prefixIcon: PhosphorIcon(
              PhosphorIconsBold.magnifyingGlass,
              size: 19,
            ),
            hintText: 'Search events or projects',
          ),
          onChanged: (s) => setState(() => query = s.trim().toLowerCase()),
        ),
        const SizedBox(height: 16),
        ...eventList(
          schedule.where(
            (e) =>
                '${e['title']} ${project(e['project'])} ${e['type']} ${e['location']}'
                    .toLowerCase()
                    .contains(query),
          ),
        ),
      ] else ...[
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 8,
          children: [
            Text.rich(
              TextSpan(
                text: '${minutes ~/ 60}h ${minutes % 60}m',
                style: times.copyWith(
                  fontWeight: FontWeight.w700,
                  fontSize: 18,
                  letterSpacing: -.6,
                ),
                children: [
                  TextSpan(
                    text: ' logged',
                    style: TextStyle(
                      fontSize: 14,
                      color: colors.onSurfaceVariant,
                      fontWeight: FontWeight.w500,
                      letterSpacing: 0,
                    ),
                  ),
                ],
              ),
            ),
            StatusTag(report['status']),
            TextButton.icon(
              onPressed: () {
                taskFilter = 'Open';
                teamTasks = false;
                selectTab(2);
              },
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 4),
              ),
              iconAlignment: IconAlignment.end,
              icon: const PhosphorIcon(
                PhosphorIconsBold.arrowUpRight,
                size: 15,
              ),
              label: Text('$open open ${open == 1 ? 'task' : 'tasks'}'),
            ),
          ],
        ),
        if (logDay == null && (deadlines.isNotEmpty || due.isNotEmpty)) ...[
          if (due.isNotEmpty) ...[
            const SizedBox(height: 4),
            LinearProgressIndicator(
              value: done / due.length,
              minHeight: 6,
              borderRadius: BorderRadius.circular(4),
              backgroundColor: colors.outlineVariant,
              color: _recoveryColor(colors),
            ),
            const SizedBox(height: 8),
            Text(
              'Due today · $done of ${due.length} done',
              style: TextStyle(color: colors.onSurfaceVariant, fontSize: 14),
            ),
          ],
          for (final t in deadlines.take(2))
            ListTile(
              onTap: () => previewTask(t),
              contentPadding: EdgeInsets.zero,
              leading: PhosphorIcon(
                PhosphorIconsDuotone.flag,
                color: t['end'].compareTo(date) < 0
                    ? colors.error
                    : colors.onSurfaceVariant,
              ),
              title: Text(
                t['title'],
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontWeight: FontWeight.w600,
                  fontSize: 16,
                ),
              ),
              trailing: Text(
                DateFormat('d MMM').format(DateTime.parse(t['end'])),
                style: times.copyWith(
                  color: t['end'].compareTo(date) < 0
                      ? colors.error
                      : colors.onSurfaceVariant,
                ),
              ),
            ),
        ],
        if (current != null && logDay == null)
          tile(
            PhosphorIconsDuotone.mapPinLine,
            current['member'] == me['id'] ? 'On standby' : 'Backup',
            '${project(current['project'])} until ${clock(current['end'])}',
            tap: () => selectTab(3),
          ),
        if (today.isNotEmpty) ...[
          heading(logDay == null ? 'Today’s schedule' : 'Schedule'),
          ...today.map(eventTile),
        ],
        Row(
          children: [
            Expanded(child: heading('Daily work')),
            TextButton.icon(
              onPressed: () => discover('Activity history'),
              icon: const PhosphorIcon(
                PhosphorIconsDuotone.clockCounterClockwise,
              ),
              label: const Text('History'),
            ),
          ],
        ),
        if (activities.isEmpty)
          empty(
            logDay == null
                ? 'No work logged today'
                : 'No work logged on this day',
          ),
        ...activities.map(activityTile),
        if (report['submittedAt'] == null &&
            (activities.isNotEmpty || report['coverage'] > 0))
          FilledButton(
            onPressed: loading ? null : submit,
            child: const Text('Submit daily report'),
          ),
      ],
    ];
  }

  List<Widget> eventList(Iterable<RowData> events) {
    final upcoming = events
        .where((e) => local(e['end']).isAfter(now()))
        .toList();
    final past = events
        .where((e) => !local(e['end']).isAfter(now()))
        .toList()
        .reversed;
    return [
      if (events.isEmpty) empty('No matching events.'),
      ...upcoming.map(eventTile),
      if (past.isNotEmpty) ...[heading('Past events'), ...past.map(eventTile)],
    ];
  }

  List<Widget> alertList() => [
    _Scene(
      count > 0 ? _rose : _mint,
      'radio',
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            count == 0
                ? 'No active incidents'
                : '$count active ${count == 1 ? 'incident' : 'incidents'}',
            style: _display(32),
          ),
          const SizedBox(height: 8),
          _Glass(
            child: TextButton.icon(
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 16),
              ),
              onPressed: loading ? null : filterAlerts,
              icon: const PhosphorIcon(PhosphorIconsDuotone.funnel, size: 20),
              label: Text(
                alertFilters.isEmpty
                    ? 'Search & filter'
                    : 'Filters · ${alertFilters.length}',
              ),
            ),
          ),
        ],
      ),
    ),
    if ((device['drill'] ?? '').isNotEmpty && device['drill'] != silenced)
      Panel(
        SheetOption(
          'DRILL · Standby rehearsal',
          PhosphorIconsDuotone.siren,
          () => incident(device['drill']),
        ),
      ),
    switcher(
      'Active',
      'History',
      history,
      loading
          ? null
          : (s) {
              history = s;
              page = 1;
              alerts = [];
              load(onlyAlerts: true);
            },
    ),
    if (alerts.isEmpty && loading) const _LoadingRows(),
    if (alerts.isEmpty && !loading && error == null)
      if (history || alertFilters.isNotEmpty)
        empty(
          alertFilters.isNotEmpty
              ? 'No matching incidents'
              : 'No recovered incidents',
        )
      else ...[
        ListTile(
          contentPadding: EdgeInsets.zero,
          leading: PhosphorIcon(
            PhosphorIconsDuotone.broadcast,
            color: pagerStatus(device) == 'Connected'
                ? _recoveryColor(colors)
                : colors.error,
          ),
          title: Text('Pager · ${pagerStatus(device)}', style: _display(18)),
          subtitle: Text(
            (device['lastSync'] ?? 0) > 0
                ? 'Last check ${DateFormat.Hms().format(DateTime.fromMillisecondsSinceEpoch(device['lastSync']))}'
                : 'Check delivery and sound settings',
          ),
          trailing: const PhosphorIcon(PhosphorIconsBold.caretRight, size: 17),
          onTap: pager,
        ),
        const Divider(),
        if ((recovered ?? []).isNotEmpty) ...[
          heading('Latest recoveries'),
          for (final r in recovered!)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: Severity(r['severity']),
              title: Text(
                r['source'],
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
              subtitle: Text('Recovered · ${stamp(r['recoveredAt'])}'),
              onTap: () => incident(r['id']),
            ),
        ],
        heading('Standby right now'),
        if (!roster.any((r) => covers(r, now())))
          const Text('No active shifts'),
        for (final r in roster.where((r) => covers(r, now())))
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(name(r['member'])),
            subtitle: Text(
              '${project(r['project'])} · until ${stamp(r['end'])}',
            ),
            leading: const PhosphorIcon(PhosphorIconsDuotone.shieldCheck),
          ),
        SheetOption('View team roster', PhosphorIconsDuotone.usersThree, () {
          teamDuty = true;
          selectTab(3);
        }),
      ],
    for (final r in alerts)
      Panel(
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Severity(r['severity']),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    project(r['project']),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                if (r['muteUntil'] != null &&
                    local(r['muteUntil']).isAfter(now()))
                  const Text('Muted'),
              ],
            ),
            const SizedBox(height: 8),
            Text(r['source'], style: _display(24)),
            if (r['title'] != r['source'])
              Text(
                incidentTitle(r, r['source']),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
            const Divider(height: 26),
            Row(
              children: [
                PhosphorIcon(
                  history
                      ? PhosphorIconsDuotone.checkCircle
                      : r['responder'] == null
                      ? PhosphorIconsDuotone.timer
                      : PhosphorIconsDuotone.userCircle,
                  size: 19,
                  color: history ? _recoveryColor(colors) : colors.primary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    history
                        ? '${r['closedAt'] == null ? 'Recovered' : 'Closed'} · ${stamp(r['recoveredAt'])}'
                        : r['responder'] == null
                        ? 'Unclaimed · Due ${stamp(r['deadline'])}'
                        : 'Responding · ${name(r['responder'])}',
                    style: times.copyWith(
                      fontWeight: FontWeight.w500,
                      color: history
                          ? _recoveryColor(colors)
                          : colors.onSurface,
                    ),
                  ),
                ),
                const PhosphorIcon(PhosphorIconsBold.caretRight, size: 15),
              ],
            ),
          ],
        ),
        tap: () => incident(r['id']),
      ),
    if (page > 1 || more)
      Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          IconButton(
            tooltip: 'Previous',
            onPressed: page == 1 || loading
                ? null
                : () {
                    page--;
                    load(onlyAlerts: true);
                  },
            icon: const PhosphorIcon(PhosphorIconsBold.arrowLeft),
          ),
          Text('Page $page'),
          IconButton(
            tooltip: 'Next',
            onPressed: !more || loading
                ? null
                : () {
                    page++;
                    load(onlyAlerts: true);
                  },
            icon: const PhosphorIcon(PhosphorIconsBold.arrowRight),
          ),
        ],
      ),
  ];
  Widget detailLine(
    PhosphorDuotoneIconData icon,
    String label, {
    Color? color,
  }) => Row(
    children: [
      PhosphorIcon(icon, size: 16, color: color ?? colors.onSurfaceVariant),
      const SizedBox(width: 8),
      Expanded(
        child: Text(
          label,
          style: times.copyWith(
            color: color ?? colors.onSurfaceVariant,
            fontSize: 14,
          ),
        ),
      ),
    ],
  );

  Widget taskTile(RowData t) {
    final today = now();
    final due = DateTime.parse(t['end']);
    final lateTask =
        t['status'] != 'Done' && t['end'].compareTo(dateKey(today)) < 0;
    final date = DateFormat(due.year == today.year ? 'd MMM' : 'd MMM yyyy')
        .format(due);
    final checklist = t['checklist'] as List? ?? const [];
    return Panel(
      Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 1),
            child: PhosphorIcon(
              t['status'] == 'Done'
                  ? PhosphorIconsDuotone.checkCircle
                  : t['status'] == 'Blocked'
                  ? PhosphorIconsDuotone.prohibit
                  : t['status'] == 'In Progress'
                  ? PhosphorIconsDuotone.circleHalf
                  : PhosphorIconsDuotone.circleDashed,
              size: 24,
              color: t['status'] == 'Done'
                  ? _recoveryColor(colors)
                  : lateTask
                  ? colors.error
                  : colors.primary,
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(t['title'], style: _display(18)),
                const SizedBox(height: 4),
                Text(
                  '${project(t['project'])}${(tab == 2 && teamTasks) || (tab == 4 && teamCalendar) ? ' · ${name(t['assignee'])}' : ''}',
                  style: TextStyle(color: colors.onSurfaceVariant),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(
                      DateUtils.isSameDay(due, today)
                          ? 'Due today'
                          : '${lateTask ? 'Overdue' : 'Due'} · $date',
                      style: times.copyWith(
                        color: lateTask
                            ? colors.error
                            : colors.onSurfaceVariant,
                        fontWeight: FontWeight.w500,
                        fontSize: 12,
                      ),
                    ),
                    StatusTag(t['status']),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        PhosphorIcon(
                          PhosphorIconsDuotone.flag,
                          size: 15,
                          color: colors.onSurfaceVariant,
                        ),
                        const SizedBox(width: 4),
                        Text(
                          t['priority'],
                          style: TextStyle(
                            fontSize: 12,
                            color: colors.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
                if (checklist.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  for (final item in checklist.take(3))
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      child: Row(
                        children: [
                          PhosphorIcon(
                            item['done'] == true
                                ? PhosphorIconsFill.checkSquare
                                : PhosphorIconsDuotone.square,
                            size: 18,
                            color: item['done'] == true
                                ? _recoveryColor(colors)
                                : colors.onSurfaceVariant,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              item['label'],
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                decoration: item['done'] == true
                                    ? TextDecoration.lineThrough
                                    : null,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  if (checklist.length > 3)
                    Text('+ ${checklist.length - 3} more'),
                ],
                if (tab == 2 &&
                    t['status'] != 'Done' &&
                    (t['assignee'] == me['id'] ||
                        t['collaborators'].contains(me['id']))) ...[
                  const SizedBox(height: 8),
                  const Divider(height: 1),
                  Wrap(
                    spacing: 8,
                    children: [
                      TextButton.icon(
                        style: TextButton.styleFrom(padding: EdgeInsets.zero),
                        icon: const PhosphorIcon(
                          PhosphorIconsDuotone.notePencil,
                          size: 18,
                        ),
                        onPressed: () => add(task: t),
                        label: const Text('Log work'),
                      ),
                      TextButton.icon(
                        style: TextButton.styleFrom(padding: EdgeInsets.zero),
                        icon: const PhosphorIcon(
                          PhosphorIconsDuotone.chatCircle,
                          size: 18,
                        ),
                        onPressed: () => discussion('tasks', t, canEditTask(t)),
                        label: const Text('Discuss'),
                      ),
                    ],
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
      tap: () => previewTask(t),
    );
  }

  List<Widget> taskList() {
    final today = dateKey(now());
    final scope = teamTasks ? projectTasks : tasks;
    final active = scope.where((t) => t['status'] != 'Done');
    final lateCount = active.where((t) => t['end'].compareTo(today) < 0).length;
    final todayCount = active.where((t) => t['end'] == today).length;
    final rows = scope.where((t) {
      if (!'${t['title']} ${project(t['project'])} ${name(t['assignee'])} ${t['priority']} ${t['status']}'
          .toLowerCase()
          .contains(query)) {
        return false;
      }
      if (taskFilter == 'Done') return t['status'] == 'Done';
      if (t['status'] == 'Done') return false;
      return switch (taskFilter) {
        'Today' => t['end'] == today,
        'Overdue' => t['end'].compareTo(today) < 0,
        _ => true,
      };
    });
    return [
      _Scene(
        _butter,
        'orbi-survey',
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              active.isEmpty
                  ? 'All clear'
                  : '${active.length} open ${active.length == 1 ? 'task' : 'tasks'}',
              style: _display(32),
            ),
            if (active.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(
                '$lateCount overdue · $todayCount today',
                style: const TextStyle(fontWeight: FontWeight.w500),
              ),
            ],
            const SizedBox(height: 8),
            _Glass(
              child: TextButton.icon(
                onPressed: editTask,
                style: TextButton.styleFrom(
                  minimumSize: const Size(48, 48),
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                ),
                icon: const PhosphorIcon(PhosphorIconsBold.plus, size: 18),
                label: const Text('New task'),
              ),
            ),
          ],
        ),
      ),
      Row(
        children: [
          Expanded(
            child: switcher(
              'Mine',
              'Team',
              teamTasks,
              (v) => setState(() => teamTasks = v),
            ),
          ),
          const SizedBox(width: 8),
          IconButton(
            tooltip: searchingTasks ? 'Close task search' : 'Search tasks',
            onPressed: () => setState(() {
              searchingTasks = !searchingTasks;
              query = '';
            }),
            icon: PhosphorIcon(
              searchingTasks
                  ? PhosphorIconsBold.x
                  : PhosphorIconsBold.magnifyingGlass,
              size: 21,
            ),
          ),
        ],
      ),
      if (searchingTasks)
        TextField(
          autofocus: true,
          textInputAction: TextInputAction.search,
          decoration: const InputDecoration(
            prefixIcon: PhosphorIcon(
              PhosphorIconsBold.magnifyingGlass,
              size: 19,
            ),
            hintText: 'Search tasks or projects',
          ),
          onChanged: (value) =>
              setState(() => query = value.trim().toLowerCase()),
        ),
      Container(
        margin: const EdgeInsets.only(bottom: 16, top: 4),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(16),
          color: colors.onSurface.withValues(alpha: .055),
        ),
        child: Row(
          children: [
            for (final option in const ['Open', 'Today', 'Overdue', 'Done'])
              Expanded(
                child: Semantics(
                  selected: taskFilter == option,
                  child: TextButton(
                    style: TextButton.styleFrom(
                      backgroundColor: option == taskFilter
                          ? colors.primary
                          : Colors.transparent,
                      foregroundColor: option == taskFilter
                          ? colors.onPrimary
                          : colors.onSurfaceVariant,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                      padding: const EdgeInsets.symmetric(horizontal: 2),
                    ),
                    onPressed: () => setState(() => taskFilter = option),
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(option),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
      if (rows.isEmpty)
        empty(
          query.isNotEmpty
              ? 'No matching tasks'
              : taskFilter == 'Today'
              ? 'No tasks due today'
              : 'No ${taskFilter == 'Done' ? 'completed' : taskFilter.toLowerCase()} tasks',
        ),
      for (final row in rows) taskTile(row),
    ];
  }

  Widget shiftTile(RowData s) {
    final active = covers(s, now());
    return Panel(
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: Text(project(s['project']), style: _display(18))),
              StatusTag(
                active
                    ? 'On duty'
                    : s['member'] == me['id']
                    ? 'Primary'
                    : s['backup'] == me['id']
                    ? 'Backup'
                    : 'Scheduled',
              ),
            ],
          ),
          Text(s['category'], style: TextStyle(color: colors.onSurfaceVariant)),
          Container(
            margin: const EdgeInsets.symmetric(vertical: 16),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: _pageColor(context, _mint),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Row(
              children: [
                for (final key in ['start', 'end']) ...[
                  if (key == 'end')
                    const Padding(
                      padding: EdgeInsets.symmetric(horizontal: 16),
                      child: PhosphorIcon(
                        PhosphorIconsBold.arrowRight,
                        size: 20,
                      ),
                    ),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        FittedBox(
                          fit: BoxFit.scaleDown,
                          child: Text(clock(s[key]), style: _display(24)),
                        ),
                        Text(
                          DateFormat('EEE, d MMM').format(local(s[key])),
                          style: times.copyWith(fontSize: 14),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
          detailLine(
            PhosphorIconsDuotone.userCircle,
            'Primary: ${name(s['member'])}',
          ),
          const SizedBox(height: 8),
          detailLine(
            PhosphorIconsDuotone.shieldCheck,
            'Backup: ${name(s['backup'])}',
          ),
          if ((s['notes'] ?? '').isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 16),
              child: Text(s['notes']),
            ),
          if (admin || s['creator'] == me['id'] || s['member'] == me['id'])
            SheetOption(
              'Edit handover',
              PhosphorIconsDuotone.notePencil,
              () => handover(s),
            ),
        ],
      ),
    );
  }

  Future<void> handover(RowData shift) async {
    String notes = shift['notes'] ?? '';
    bool saving = false;
    final saved = await workSheet<bool>(
      context,
      'Shift handover',
      PhosphorIconsDuotone.notePencil,
      (c) => StatefulBuilder(
        builder: (context, update) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('${name(shift['member'])} · ${stamp(shift['start'])}'),
            const SizedBox(height: 16),
            TextFormField(
              initialValue: notes,
              enabled: !saving,
              maxLength: 6000,
              minLines: 4,
              maxLines: 8,
              decoration: const InputDecoration(
                labelText: 'Shift notes',
                hintText: 'Open issues and next steps',
              ),
              onChanged: (s) => notes = s,
            ),
            FilledButton(
              onPressed: saving
                  ? null
                  : () async {
                      update(() => saving = true);
                      try {
                        await api(
                          'standby/${shift['id']}',
                          method: 'PUT',
                          body: {...shift, 'notes': notes},
                        );
                        if (c.mounted) Navigator.pop(c, true);
                      } catch (e) {
                        if (context.mounted) {
                          update(() => saving = false);
                          notify(context, message(e), kind: Notice.error);
                        }
                      }
                    },
              child: const Text('Save handover'),
            ),
          ],
        ),
      ),
    );
    if (mounted && saved == true) await load();
  }

  List<Widget> teamStatus() {
    final at = now();
    final active = roster.where((r) => covers(r, at)).toList();
    final plans = dutyByMember(at, availability, schedule);
    final time = DateFormat.Hm().format(at);
    final hours = settings['hours'];
    final working =
        settings['workingDays']?.contains(at.weekday % 7) == true &&
        hours != null &&
        time.compareTo(hours['start']) >= 0 &&
        time.compareTo(hours['end']) < 0;
    final members = users.where((u) => u['active'] == true).toList();
    bool onsite(RowData r) =>
        r['type'] == 'Onsite Visit' || r['status'] == 'Onsite';
    bool current(RowData r) => r['status'] != 'Completed' && covers(r, at);
    int priority(RowData u) {
      final rows = plans[u['id']] ?? const <RowData>[];
      if (rows.any((r) => onsite(r) && current(r))) return 0;
      if (rows.any(onsite)) return 1;
      return rows.any(current) ? 2 : 3;
    }

    members.sort((a, b) {
      final order = priority(a).compareTo(priority(b));
      return order == 0 ? a['name'].compareTo(b['name']) : order;
    });
    final visits = [
      ...availability,
      ...schedule,
    ].where((r) => onsite(r) && onDay(r, at)).toList()..sort(by('start'));

    Widget sectionTitle(String title) => Padding(
      padding: const EdgeInsets.only(top: 16, bottom: 8),
      child: Text(title, style: _display(24)),
    );

    Widget crew(RowData r) {
      final ids = r['member'] == null ? attendees(r) : <String>{r['member']};
      const palette = [_lilac, _mint, _butter, _sky, Color(0xffffc9dc)];
      Widget person(String id) {
        final label = name(id);
        final initials = label
            .trim()
            .split(RegExp(r'\s+'))
            .take(2)
            .map((s) => s.characters.take(1))
            .join()
            .toUpperCase();
        return Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            ExcludeSemantics(
              child: CircleAvatar(
                radius: 12,
                backgroundColor: palette[id.hashCode % palette.length],
                foregroundColor: _ink,
                child: Text(initials, style: _display(12)),
              ),
            ),
            const SizedBox(width: 8),
            Flexible(
              child: Text(
                label,
                style: const TextStyle(
                  fontWeight: FontWeight.w600,
                  fontSize: 14,
                ),
              ),
            ),
          ],
        );
      }

      return Wrap(
        spacing: 16,
        runSpacing: 8,
        children: ids.map(person).toList(),
      );
    }

    Widget stop(RowData r, {bool expanded = false}) {
      final p = projects.where((p) => p['id'] == r['project']).firstOrNull;
      final fields = <String>{
        r['location'] ?? '',
        r['client'] ?? '',
        p?['client'] ?? '',
        p?['name'] ?? '',
        r['title'] ?? '',
        r['type'] ?? r['status'],
      }..remove('');
      final title = fields.first;
      final secondary = fields
          .skip(1)
          .where((s) => !onsite(r) || s != (r['type'] ?? r['status']))
          .join(' · ');
      final start = local(r['start']), end = local(r['end']);
      final live = current(r);
      final phase = live
          ? 'Now'
          : r['status'] == 'Completed'
          ? 'Completed'
          : start.isAfter(at)
          ? 'Later'
          : 'Past';
      final accent = live ? _recoveryColor(colors) : colors.primary;
      final span = r['allDay'] == true
          ? 'All day'
          : '${DateUtils.isSameDay(start, at) ? clock(r['start']) : stamp(r['start'])} – ${DateUtils.isSameDay(end, at) ? clock(r['end']) : stamp(r['end'])}';
      final notes = <String>{r['description'] ?? '', r['notes'] ?? ''}
        ..remove('');
      return LayoutBuilder(
        builder: (c, bounds) {
          final side =
              bounds.maxWidth >= 322 &&
              MediaQuery.textScalerOf(c).scale(14) <= 15 &&
              DateUtils.isSameDay(start, at) &&
              DateUtils.isSameDay(end, at);
          final timeBlock = Wrap(
            direction: side ? Axis.vertical : Axis.horizontal,
            spacing: 8,
            runSpacing: 4,
            crossAxisAlignment: side
                ? WrapCrossAlignment.start
                : WrapCrossAlignment.center,
            children: [
              Text(
                span,
                style: times.copyWith(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  color: colors.primary,
                ),
              ),
              Text(
                phase,
                style: TextStyle(
                  color: accent,
                  fontWeight: FontWeight.w600,
                  fontSize: 12,
                ),
              ),
            ],
          );
          final body = Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (!side) ...[timeBlock, const SizedBox(height: 4)],
              Text(title, style: _display(expanded ? 24 : 18)),
              if (secondary.isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(
                  secondary,
                  maxLines: expanded ? null : 2,
                  overflow: expanded ? null : TextOverflow.ellipsis,
                  style: TextStyle(
                    color: colors.onSurfaceVariant,
                    fontSize: 14,
                    height: 1.4,
                  ),
                ),
              ],
              if (onsite(r)) ...[const SizedBox(height: 8), crew(r)],
              if (expanded) ...[
                for (final note in notes)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Text(note),
                  ),
                if (r['type'] != null)
                  TextButton.icon(
                    onPressed: () {
                      Navigator.pop(c);
                      details(r, event: true);
                    },
                    icon: const PhosphorIcon(
                      PhosphorIconsDuotone.calendarDots,
                      size: 18,
                    ),
                    label: const Text('Open event'),
                  ),
              ],
            ],
          );
          return Padding(
            padding: const EdgeInsets.symmetric(vertical: 16),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (side) SizedBox(width: 120, child: timeBlock),
                Expanded(child: body),
                if (!expanded)
                  const Padding(
                    padding: EdgeInsets.only(left: 8),
                    child: PhosphorIcon(PhosphorIconsBold.caretRight, size: 16),
                  ),
              ],
            ),
          );
        },
      );
    }

    void agendaSheet(String title, List<RowData> rows, List<String> shiftsNow) {
      workSheet<void>(
        context,
        title,
        PhosphorIconsDuotone.mapPin,
        (c) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            DecoratedBox(
              decoration: BoxDecoration(
                color: _pageColor(c, _lilac),
                borderRadius: BorderRadius.circular(16),
              ),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            DateFormat('EEEE, d MMM').format(at),
                            style: _display(18),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            '${rows.length} ${rows.length == 1 ? 'entry' : 'entries'} · ${settings['timezone']}',
                          ),
                          for (final shift in shiftsNow) Text(shift),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(8),
                      child: Image.asset(
                        'assets/orbi-field-map.webp',
                        width: 72,
                        height: 72,
                        excludeFromSemantics: true,
                      ),
                    ),
                  ],
                ),
              ),
            ),
            for (final (i, r) in rows.indexed) ...[
              if (i > 0) const Divider(height: 1),
              stop(r, expanded: true),
            ],
          ],
        ),
      );
    }

    Widget member(RowData u) {
      final id = u['id'];
      final rows = plans[id] ?? const <RowData>[];
      final statuses = <String>{
        for (final r in rows.where(current))
          onsite(r) ? 'Onsite' : r['type'] ?? r['status'],
      };
      final shiftsNow = [
        for (final s in active)
          if (s['member'] == id || s['backup'] == id)
            '${s['member'] == id ? 'Standby' : 'Backup'} until ${clock(s['end'])}',
      ];
      final status = statuses.isNotEmpty
          ? statuses.join(' · ')
          : hours == null || settings['workingDays'] == null
          ? 'No scheduled commitments'
          : working
          ? 'Free · No location set'
          : 'Outside work hours';
      final tint = statuses.contains('Onsite')
          ? _butter
          : statuses.contains('Office')
          ? _mint
          : _lilac;
      return ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 16),
        minVerticalPadding: 8,
        horizontalTitleGap: 16,
        leading: CircleAvatar(
          radius: 16,
          backgroundColor: _pageColor(context, tint),
          foregroundColor: colors.onSurface,
          child: Text((u['name'] as String).characters.first.toUpperCase()),
        ),
        title: Text(u['name'], style: _display(18)),
        subtitle: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            StatusTag(
              status,
              color: statuses.isEmpty
                  ? colors.onSurfaceVariant
                  : colors.primary,
            ),
            for (final line in shiftsNow)
              Text(
                line,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 14, color: colors.onSurfaceVariant),
              ),
          ],
        ),
        trailing: rows.isEmpty
            ? null
            : const PhosphorIcon(PhosphorIconsBold.caretRight, size: 15),
        onTap: rows.isEmpty
            ? null
            : () => agendaSheet(u['name'], rows, shiftsNow),
      );
    }

    return [
      if (visits.isNotEmpty) ...[
        sectionTitle(
          '${DateFormat('EEEE').format(at)} · ${visits.length} ${visits.length == 1 ? 'visit' : 'visits'}',
        ),
        Material(
          color: colors.surface,
          borderRadius: BorderRadius.circular(16),
          clipBehavior: Clip.antiAlias,
          child: Column(
            children: [
              for (final (i, r) in visits.indexed) ...[
                if (i > 0) const Divider(height: 1, indent: 16, endIndent: 16),
                InkWell(
                  onTap: () => agendaSheet('Onsite visit', [r], []),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: stop(r),
                  ),
                ),
              ],
            ],
          ),
        ),
      ],
      Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          sectionTitle('Team · $time'),
          Text(
            '${members.where((u) => priority(u) == 0).length} onsite · ${members.length} total',
            style: TextStyle(color: colors.onSurfaceVariant),
          ),
        ],
      ),
      if (members.isEmpty)
        empty('No active team members')
      else
        Material(
          color: colors.surface,
          borderRadius: BorderRadius.circular(16),
          clipBehavior: Clip.antiAlias,
          child: Column(
            children: [
              for (final (i, u) in members.indexed) ...[
                if (i > 0) const Divider(height: 1, indent: 64),
                member(u),
              ],
            ],
          ),
        ),
      sectionTitle('Standby roster'),
      ...roster.where((s) => local(s['end']).isAfter(at)).map(shiftTile),
    ];
  }

  void pickAgenda(DateTime d) {
    HapticFeedback.selectionClick();
    setState(() => agendaDay = DateUtils.isSameDay(d, now()) ? null : d);
  }

  List<Widget> agenda() {
    final day = agendaDay ?? DateUtils.dateOnly(now());
    bool include(RowData r) =>
        calendarProject == null || r['project'] == calendarProject;
    final visibleEvents = (teamCalendar ? schedule : myEvents).where(include);
    final visibleShifts = (teamCalendar ? roster : shifts).where(include);
    final visibleTasks = (teamCalendar ? projectTasks : tasks).where(include);
    final entries = visibleEvents.where((e) => onDay(e, day)).toList();
    final duty = visibleShifts.where((s) => onDay(s, day));
    final due = visibleTasks.where(
      (t) => t['end'] == dateKey(day) && t['status'] != 'Done',
    );
    return [
      _LightField(
        _sky,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
          child: _Glass(
            radius: BorderRadius.circular(16),
            child: switcher(
              'Month',
              'Week',
              !month,
              (week) => setState(() => month = !week),
            ),
          ),
        ),
      ),
      AgendaCalendar(
        day: day,
        month: month,
        events: visibleEvents,
        shifts: visibleShifts,
        tasks: visibleTasks,
        pick: pickAgenda,
      ),
      Wrap(
        spacing: 8,
        runSpacing: 4,
        children: [
          FilterChip(
            label: Text(
              'Team',
              style: TextStyle(
                color: teamCalendar ? colors.onPrimary : colors.onSurface,
              ),
            ),
            selected: teamCalendar,
            onSelected: (v) => setState(() => teamCalendar = v),
          ),
          FilterChip(
            label: Text(
              'Hourly',
              style: TextStyle(
                color: hourly ? colors.onPrimary : colors.onSurface,
              ),
            ),
            selected: hourly,
            onSelected: (v) => setState(() => hourly = v),
          ),
          ActionChip(
            label: Text(
              calendarProject == null ? 'Project' : project(calendarProject),
              overflow: TextOverflow.ellipsis,
            ),
            onPressed: () async {
              final p = await workSheet<String>(
                context,
                'Filter by project',
                PhosphorIconsDuotone.folderOpen,
                (c) => Column(
                  children: [
                    SheetOption(
                      'All projects',
                      PhosphorIconsDuotone.folderOpen,
                      () => Navigator.pop(c, ''),
                    ),
                    for (final r in projects)
                      if (!r['archived'])
                        SheetOption(
                          r['name'],
                          PhosphorIconsDuotone.folderOpen,
                          () => Navigator.pop(c, r['id']),
                        ),
                  ],
                ),
              );
              if (mounted && p != null) {
                setState(() => calendarProject = p.isEmpty ? null : p);
              }
            },
          ),
        ],
      ),
      const SizedBox(height: 8),
      heading(
        agendaDay == null
            ? 'Today, ${DateFormat('d MMM').format(day)}'
            : DateFormat('EEEE, d MMM').format(day),
      ),
      for (final e in entries)
        if (schedule.any((other) => conflictsWith(e, other)) ||
            availability.any((r) => conflictsWith(e, r)))
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: PhosphorIcon(
              PhosphorIconsDuotone.warningCircle,
              color: colors.error,
            ),
            title: Text('Conflict · ${e['title']}'),
            onTap: () => details(e, event: true),
          ),
      if (hourly)
        ...hours(day, entries, duty)
      else ...[
        ...entries.map(eventTile),
        ...duty.map(shiftTile),
      ],
      if (due.isNotEmpty) ...[heading('Tasks due'), ...due.map(taskTile)],
      if (!hourly && entries.isEmpty && duty.isEmpty && due.isEmpty)
        empty('Nothing scheduled for this day'),
      if (agendaDay == null && !hourly) ...[
        if (visibleEvents.any(
          (e) => dateKey(local(e['start'])).compareTo(dateKey(day)) > 0,
        ))
          heading('Coming up'),
        ...visibleEvents
            .where(
              (e) => dateKey(local(e['start'])).compareTo(dateKey(day)) > 0,
            )
            .map(eventTile),
      ],
    ];
  }

  List<Widget> hours(
    DateTime day,
    List<RowData> entries,
    Iterable<RowData> duty,
  ) {
    final midnight = tz.TZDateTime(tz.local, day.year, day.month, day.day);
    final rows = [...entries, ...duty]..sort(by('start'));
    return [
      for (final r in rows.where((r) => r['allDay'] == true)) eventTile(r),
      for (var h = 0; h < 24; h++)
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              width: 68,
              child: TextButton(
                onPressed: () =>
                    editEvent(null, midnight.add(Duration(hours: h))),
                child: Text(
                  '${h.toString().padLeft(2, '0')}:00',
                  semanticsLabel: 'Add event at $h:00',
                  style: times,
                ),
              ),
            ),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Divider(height: 1),
                  for (final r in rows)
                    if (r['allDay'] != true &&
                        local(r['start'])
                            .isBefore(midnight.add(Duration(hours: h + 1))) &&
                        local(r['end'])
                            .isAfter(midnight.add(Duration(hours: h))))
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text(
                          r['title'] ?? 'Standby · ${name(r['member'])}',
                        ),
                        subtitle: Text(
                          '${clock(r['start'])} – ${clock(r['end'])}',
                        ),
                        onTap: () => r['member'] == null
                            ? details(r, event: true)
                            : workSheet<void>(
                                context,
                                'Coverage',
                                PhosphorIconsDuotone.clock,
                                (_) => shiftTile(r),
                              ),
                      ),
                ],
              ),
            ),
          ],
        ),
    ];
  }

  Iterable<RowData> get upcomingShifts =>
      shifts.where((s) => local(s['end']).isAfter(now()));

  List<Widget> content() => switch (tab) {
    0 => home(),
    1 => alertList(),
    2 => taskList(),
    3 => [
      _Scene(
        _mint,
        'orbi-service',
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                if (pagerStatus(device) == 'Connected') ...[
                  Icon(Icons.circle, size: 8, color: _recoveryColor(colors)),
                  const SizedBox(width: 8),
                ],
                Expanded(
                  child: Text(
                    pagerStatus(device) == 'Connected'
                        ? 'Pager connected'
                        : pagerStatus(device),
                    style: _display(18),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            _Glass(
              child: TextButton.icon(
                style: TextButton.styleFrom(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                ),
                onPressed: pager,
                icon: const PhosphorIcon(
                  PhosphorIconsDuotone.bellRinging,
                  size: 18,
                ),
                label: const FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text('Manage pager'),
                ),
              ),
            ),
          ],
        ),
        compact: true,
      ),
      switcher(
        'Team',
        'My coverage',
        !teamDuty,
        (v) => setState(() => teamDuty = !v),
      ),
      if (teamDuty)
        ...teamStatus()
      else ...[
        if (upcomingShifts.isEmpty) ...[
          empty('No upcoming standby assignments'),
          heading('Team coverage'),
          for (final s
              in roster.where((s) => local(s['end']).isAfter(now())).take(2))
            shiftTile(s),
          SheetOption(
            'Check team availability',
            PhosphorIconsDuotone.usersThree,
            () => setState(() => teamDuty = true),
          ),
        ],
        ...upcomingShifts.map(shiftTile),
      ],
    ],
    _ => agenda(),
  };
  void selectTab(int n) {
    if (tab == n) return;
    FocusScope.of(context).unfocus();
    HapticFeedback.selectionClick();
    setState(() {
      tab = n;
      searchingTasks = false;
      query = '';
    });
    if (n == 1) {
      recovered = null;
      health();
      load(onlyAlerts: true);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    extendBody: true,
    appBar: AppBar(
      flexibleSpace: _LightField(
        tab == 1 && count == 0 ? _mint : destinations[tab].tint,
      ),
      animateColor: !MediaQuery.disableAnimationsOf(context),
      titleSpacing: 16,
      title: Semantics(
        button: ready,
        hint: ready ? 'About Orbitail' : null,
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: ready
              ? () => _aboutOrbitail(context, settings, workspaceLogo)
              : null,
          child: _WorkspaceIdentity(settings, workspaceLogo, compact: true),
        ),
      ),
      actions: [
        IconButton(
          tooltip: pagerStatus(device),
          color: pagerStatus(device) == 'Connected'
              ? _recoveryColor(colors)
              : colors.primary,
          onPressed: device['notifications'] == false
              ? () => native.invokeMethod('settings', 'notifications')
              : pager,
          icon: PhosphorIcon(
            pagerStatus(device) == 'Connected'
                ? PhosphorIconsDuotone.broadcast
                : PhosphorIconsDuotone.bellSlash,
            size: 20,
          ),
        ),
        IconButton(
          tooltip: 'Search workspace',
          onPressed: ready ? () => discover('Search workspace') : null,
          icon: const PhosphorIcon(PhosphorIconsBold.magnifyingGlass, size: 21),
        ),
        IconButton(
          tooltip: 'Inbox',
          onPressed: ready ? () => discover('Inbox') : null,
          icon: Badge.count(
            count: unread,
            isLabelVisible: unread > 0,
            child: const PhosphorIcon(PhosphorIconsDuotone.bell),
          ),
        ),
        IconButton(
          tooltip: 'Settings',
          icon: CircleAvatar(
            radius: 17,
            backgroundColor: _ink,
            foregroundColor: _butter,
            child: Text(
              (me['name'] as String? ?? '')
                  .split(' ')
                  .where((s) => s.isNotEmpty)
                  .take(2)
                  .map((s) => s.characters.first)
                  .join()
                  .toUpperCase(),
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
            ),
          ),
          onPressed: () async {
            final result = await Navigator.push(
              context,
              workPage<String>(
                PhoneSettings(
                  me: me,
                  settings: settings,
                  logo: workspaceLogo,
                  name: me['name'] ?? 'Account',
                  timezone: settings['timezone'] ?? tz.local.name,
                  pager: pager,
                ),
              ),
            );
            if (!mounted) return;
            if (result == 'out') widget.logout();
            if (result == 'refresh') load();
          },
        ),
      ],
    ),
    body: Builder(
      builder: (context) {
        final dock = MediaQuery.paddingOf(context).bottom;
        return SafeArea(
          bottom: false,
          child: Column(
            children: [
              if (loading && !ready)
                Expanded(
                  child: ListView(
                    padding: EdgeInsets.zero,
                    children: [
                      if (tab == 0)
                        _JournalWeek(DateUtils.dateOnly(now()), null),
                      const SizedBox(height: 16),
                      const Padding(
                        padding: EdgeInsets.all(16),
                        child: _LoadingRows(),
                      ),
                    ],
                  ),
                ),
              if (silenced.isNotEmpty)
                Material(
                  color: colors.primaryContainer,
                  child: ListTile(
                    leading: const PhosphorIcon(
                      PhosphorIconsDuotone.speakerSlash,
                    ),
                    title: Text(
                      silenced.startsWith('drill:')
                          ? 'DRILL · Silenced'
                          : 'Incident silenced',
                    ),
                    subtitle: Text(
                      'Tap to acknowledge · ${math.max(0, ((device['silenceUntil'] - DateTime.now().millisecondsSinceEpoch) / 1000).ceil())}s left',
                    ),
                    trailing: const PhosphorIcon(
                      PhosphorIconsBold.caretRight,
                      size: 18,
                    ),
                    onTap: () => incident(silenced),
                  ),
                ),
              if (error != null)
                ListTile(
                  title: Text(error!),
                  subtitle: synced != null
                      ? Text(
                          'Workspace synced ${DateFormat.Hm().format(synced!)}',
                        )
                      : null,
                  trailing: TextButton(
                    onPressed: load,
                    child: const Text('Retry'),
                  ),
                ),
              if (ready)
                Expanded(
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      _PageTurn(
                        tab,
                        RefreshIndicator(
                          key: ValueKey(tab),
                          onRefresh: () async {
                            await load();
                            if (mounted) await health();
                          },
                          child: ListView(
                            keyboardDismissBehavior:
                                ScrollViewKeyboardDismissBehavior.onDrag,
                            padding: EdgeInsets.only(
                              bottom:
                                  dock +
                                  (canAdd
                                      ? _FloatingAdd.size +
                                            2 * _FloatingAdd.inset
                                      : 24),
                            ),
                            physics: const ClampingScrollPhysics(
                              parent: AlwaysScrollableScrollPhysics(),
                            ),
                            children: [
                              for (final (i, child) in content().indexed)
                                if (i == 0 || child is AgendaCalendar)
                                  child
                                else
                                  Padding(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 16,
                                    ),
                                    child: child,
                                  ),
                            ],
                          ),
                        ),
                      ),
                      if (canAdd &&
                          MediaQuery.viewInsetsOf(context).bottom == 0)
                        Padding(
                          padding: EdgeInsets.only(bottom: dock),
                          child: _FloatingAdd(loading ? null : chooseAdd),
                        ),
                    ],
                  ),
                ),
            ],
          ),
        );
      },
    ),
    bottomNavigationBar: WorkDock(index: tab, count: count, select: selectTab),
  );
}
