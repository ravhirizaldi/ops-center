part of 'main.dart';

class Workspace extends StatefulWidget {
  const Workspace({super.key, required this.logout, this.onLoaded});
  final VoidCallback logout;
  final ValueChanged<bool>? onLoaded;
  @override
  State<Workspace> createState() => _WorkspaceState();
}

class _WorkspaceState extends State<Workspace>
    with SingleTickerProviderStateMixin {
  DateTime? logDay, agendaDay;
  _HomeLayout homeLayout = _HomeLayout.focus;
  final portraits = <String, Future<Uint8List?>>{};
  String taskFilter = 'Open';
  bool teamTasks = false,
      searchingTasks = false,
      teamDuty = true,
      columns = false;
  String calendarScope = 'Workspace';
  bool get teamCalendar => calendarScope != 'Mine';
  String? calendarProject, pendingAction;
  Set<String> timelineMembers = {}, timelineTypes = {};
  void timelineView({String? scope, bool? members, String? focus}) {
    setState(() {
      calendarScope = scope ?? calendarScope;
      columns = members ?? columns;
      if (calendarScope != 'Workspace') columns = false;
      if (focus != null) timelineMembers = focus.isEmpty ? {} : {focus};
    });
  }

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
  late final pages = PageController(
    initialPage: _dockOrder.indexOf(tab),
    keepPage: false,
  );
  late final _pageMorph = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 360),
  );
  late final _pageTicker = Listenable.merge([pages, _pageMorph]);
  double? _morphFrom;
  bool history = false,
      month = false,
      events = false,
      loading = false,
      more = false,
      ready = false;
  String query = '', date = '';
  String? error, openId;
  RowData me = {}, settings = {}, report = {}, device = {};
  Future<Uint8List?>? workspaceLogo;
  List<RowData> activities = [],
      invitations = [],
      alerts = [],
      tasks = [],
      projectTasks = [],
      shifts = [],
      schedule = [],
      projects = [],
      users = [];
  final snapshotTime = ValueNotifier<DateTime?>(null);
  DateTime? get synced => snapshotTime.value;
  bool _announced = false,
      _refreshing = false,
      offline = false,
      _restoredTab = false;
  bool? _queuedAlertsOnly;
  bool _queuedWorkOnly = true;
  int _inboxRequest = 0;

  bool applyMoveDelta(RowData delta) {
    final kind = delta['kind'];
    if (kind == 'milestones') return true;
    if (!mounted || !ready || loading || _refreshing) return false;
    final rows = switch (kind) {
      'tasks' => projectTasks,
      'projects' => projects,
      'schedules' => schedule,
      _ => null,
    };
    if (rows == null) return false;
    final index = rows.indexWhere((t) => t['id'] == delta['id']);
    if (index < 0) return false;
    final current = rows[index];
    final int version = delta['version'];
    if (version <= current['version']) return true;
    if (version != current['version'] + 1 || delta['status'] == 'Cancelled') {
      return false;
    }
    final RowData next = {
      ...current,
      'version': version,
      if (kind != 'projects') 'status': delta['status'] as String,
      if (kind == 'schedules') 'allDay': delta['allDay'] as bool,
      'start': delta['start'] as String,
      'end': delta['end'] as String,
    };
    if (kind == 'tasks') {
      final items = (current['checklist'] as List).cast<RowData>();
      final done = (delta['done'] as List).cast<bool>();
      if (items.length != done.length) return false;
      next['checklist'] = [
        for (var i = 0; i < items.length; i++) {...items[i], 'done': done[i]},
      ];
    }
    setState(() {
      rows[index] = next;
      if (kind == 'schedules') schedule.sort(by('start'));
      if (kind != 'tasks') return;
      final mine = tasks.indexWhere((t) => t['id'] == next['id']);
      if (mine >= 0) tasks[mine] = next;
      if (current['end'] != next['end']) {
        projectTasks.sort(by('end'));
        tasks.sort(by('end'));
      }
    });
    snapshotTime.value = now();
    return true;
  }

  Future<void> _refreshInbox() async {
    final token = ++_inboxRequest;
    try {
      final result = await api('notifications?view=count');
      if (mounted && token == _inboxRequest) {
        updateUnread(result['unread'] ?? 0);
      }
    } catch (_) {
      // The next workspace refresh reconciles the badge.
    }
  }

  int _dayRequest = 0;
  _ScreenTimer? timer;
  Timer? quietTimer;

  void _onRefresh() {
    health();
    load(silent: true, onlyAlerts: refreshSignal.value.alertsOnly);
  }

  void _drainRefresh() {
    final only = _queuedAlertsOnly;
    if (only == null || loading || _refreshing) return;
    _queuedAlertsOnly = null;
    final workOnly = _queuedWorkOnly;
    _queuedWorkOnly = true;
    if (mounted &&
        ready &&
        WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed) {
      load(silent: true, onlyAlerts: only, workOnly: workOnly);
    }
  }

  void _rememberTab() {
    final id = me['id'];
    if (id == null) return;
    writeDraft('last_tab:$id', '$tab');
  }

  @override
  void initState() {
    super.initState();
    _updates.restricted.addListener(_updatePolicy);
    refreshSignal.addListener(_onRefresh);
    inboxSignal.addListener(_refreshInbox);
    _pageMorph.addStatusListener((status) {
      if (status == AnimationStatus.completed) _morphFrom = null;
    });
    load();
    timer = _ScreenTimer(const Duration(seconds: 30), (_) {
      health();
      if (tab == 1 || date != dateKey(logDay ?? now())) {
        load(onlyAlerts: date == dateKey(logDay ?? now()), silent: true);
      }
    });
  }

  @override
  void dispose() {
    _updates.restricted.removeListener(_updatePolicy);
    refreshSignal.removeListener(_onRefresh);
    inboxSignal.removeListener(_refreshInbox);
    snapshotTime.dispose();
    _pageMorph.dispose();
    pages.dispose();
    timer?.cancel();
    quietTimer?.cancel();
    super.dispose();
  }

  void _updatePolicy() => setState(() {});
  bool get needsUpdate => _updates.restricted.value;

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

  Future<List<RowData>> records(String kind, [RowData? first]) async {
    final rows = <RowData>[];
    for (var n = 1; ; n++) {
      final result = n == 1 && first != null
          ? first
          : await api('$kind?limit=250&page=$n&order=asc');
      rows.addAll((result['items'] as List).cast<RowData>());
      if (result['more'] != true) return rows;
    }
  }

  Future<void> readDay(DateTime selected) async {
    final request = ++_dayRequest;
    final day = dateKey(selected);
    final daily = await dailyRows(day, member: me['id']);
    final reports = await api('day-reports?date=$day') as List;
    final pending = (await api('team-work') as List).cast<RowData>();
    if (request != _dayRequest) return;
    invitations = pending
        .where((r) => dateKey(now()).compareTo(r['date']) >= 0)
        .toList();
    report = reports.firstWhere((x) => x['member'] == me['id']);
    date = day;
    activities = daily..sort(by('startTime'));
  }

  Future<void> selectDay(DateTime selected) async {
    final key = dateKey(selected);
    if (loading || key == date || key.compareTo(dateKey(now())) > 0) {
      return;
    }
    setState(() {
      loading = true;
      error = null;
    });
    try {
      await readDay(selected);
      logDay = key == dateKey(now()) ? null : selected;
    } catch (e) {
      error = message(e);
    } finally {
      if (mounted) setState(() => loading = false);
      _drainRefresh();
    }
  }

  Future<void> showAlerts(Map<String, String> filters, {bool? past}) {
    setState(() {
      history = past ?? history;
      alertFilters = filters;
      page = 1;
      more = false;
      alerts = [];
    });
    return load(onlyAlerts: true);
  }

  Future<void> _readAlerts() async {
    final token = ++_inboxRequest;
    final scope = (history, page, alertFilters);
    final filters = alertFilters.entries
        .map((e) => '&${e.key}=${Uri.encodeQueryComponent(e.value)}')
        .join();
    final result = await Future.wait([
      api('alerts?view=count'),
      api(
        'alerts?view=${history ? 'history' : 'active'}&page=$page&limit=10$filters',
      ),
      api('notifications?view=count'),
    ]);
    if (!mounted) return;
    count = result[0]['count'];
    if (token == _inboxRequest) unread = result[2]['unread'] ?? 0;
    if (scope != (history, page, alertFilters)) return;
    alerts = (result[1]['items'] as List).cast<RowData>();
    more = result[1]['more'];
    if (count > 0) recovered = null;
    if (tab == 1 &&
        !history &&
        count == 0 &&
        alerts.isEmpty &&
        alertFilters.isEmpty) {
      final recent = await api('alerts?view=history&limit=3');
      recovered = (recent['items'] as List).cast<RowData>();
    }
  }

  Future<void> load({
    bool onlyAlerts = false,
    bool silent = false,
    bool workOnly = false,
  }) async {
    workOnly = workOnly && ready && silent;
    if (loading || _refreshing) {
      _queuedWorkOnly = _queuedWorkOnly && workOnly;
      _queuedAlertsOnly = (_queuedAlertsOnly ?? true) && onlyAlerts;
      return;
    }
    if (silent) {
      _refreshing = true;
    } else {
      setState(() {
        loading = true;
        error = null;
      });
    }
    var ok = false;
    try {
      if (silent && !workOnly) {
        await _readAlerts();
        if (!mounted) return;
        if (!onlyAlerts) setState(() {});
      }
      if (!onlyAlerts || !ready) {
        if (!workOnly) {
          final session = await api('me');
          me = session['me'];
          if (!_restoredTab) {
            _restoredTab = true;
            final stored = int.tryParse(
              await readDraft('last_tab:${me['id']}') ?? '',
            );
            // The lazy PageController starts on this tab when the workspace mounts.
            if (stored != null && _dockOrder.contains(stored)) tab = stored;
          }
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
        }
        final RowData? snapshot = silent ? await api('workspace') : null;
        final results = await Future.wait(
          [
            'projects',
            'users',
            'schedules',
            'standby',
            'tasks',
            'availability',
          ].map((kind) => records(kind, snapshot?[kind])),
        );
        if (!workOnly && (!silent || !loading)) await readDay(logDay ?? now());
        projects = results[0];
        users = results[1];
        portraits.removeWhere((id, _) => !users.any((u) => u['avatar'] == id));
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
        if (!mounted) return;
        snapshotTime.value = now();
        ready = true;
      }
      if (!silent) await _readAlerts();
      ok = true;
    } catch (e) {
      if (silent) {
        if (mounted) setState(() => offline = true);
      } else {
        error = message(e);
      }
    } finally {
      if (mounted) {
        setState(() {
          if (!silent) loading = false;
          _refreshing = false;
          if (ok) {
            offline = false;
            if (!onlyAlerts) error = null;
          }
        });
      }
      if (mounted && !onlyAlerts && !_announced) {
        _announced = true;
        final loaded = ready;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) widget.onLoaded?.call(loaded);
        });
      }
      if (mounted && ready && pendingAction != null) {
        quickAction(pendingAction!);
      }
      _drainRefresh();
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
    if (action == 'update' || (needsUpdate && action != 'pager')) {
      _showUpdate(context);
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
    preparePage(2);
    setState(() {
      tab = 2;
      searchingTasks = false;
      query = '';
      taskFilter = saved['status'] == 'Done' ? 'Done' : 'Open';
      teamTasks =
          saved['assignee'] != me['id'] &&
          !saved['collaborators'].contains(me['id']);
    });
    _rememberTab();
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

  DateTime get selectedDay =>
      (tab == 4
          ? agendaDay
          : tab == 0
          ? logDay
          : null) ??
      now();
  bool creating = false;
  Future<void> chooseAdd() async {
    if (creating || !ready) return;
    FocusScope.of(context).unfocus();
    final colors = Theme.of(context).colorScheme;
    final dark = colors.brightness == Brightness.dark;
    final activity = (
      'Activity',
      PhosphorIconsDuotone.notePencil,
      colors.primary,
    );
    final task = (
      'Task',
      PhosphorIconsDuotone.listChecks,
      dark ? _lilac : _violet,
    );
    final event = (
      'Event',
      PhosphorIconsDuotone.calendarPlus,
      dark ? _mint : const Color(0xff00665e),
    );
    setState(() => creating = true);
    final choice = await showGeneralDialog<String>(
      context: context,
      barrierDismissible: true,
      barrierLabel: MaterialLocalizations.of(context).modalBarrierDismissLabel,
      barrierColor: const Color(0x66101a30),
      transitionDuration: motion(context),
      transitionBuilder: (_, animation, _, child) {
        final t = animation.drive(CurveTween(curve: Curves.easeOutCubic));
        return FadeTransition(
          opacity: t,
          child: ScaleTransition(
            scale: t,
            alignment: Alignment.bottomRight,
            child: child,
          ),
        );
      },
      pageBuilder: (c, _, _) => SafeArea(
        minimum: const EdgeInsets.symmetric(horizontal: 8),
        child: Align(
          alignment: Alignment.bottomRight,
          child: Padding(
            padding: const EdgeInsets.only(bottom: 80),
            child: Material(
              color: Theme.of(c).colorScheme.surface,
              elevation: 12,
              shadowColor: const Color(0x55143161),
              borderRadius: BorderRadius.circular(28),
              clipBehavior: Clip.antiAlias,
              child: SizedBox(
                width: 264,
                child: SingleChildScrollView(
                  padding: const EdgeInsets.all(8),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      for (final (i, (label, icon, accent)) in [
                        if (tab == 2) task,
                        if (tab == 4) event,
                        activity,
                        if (tab != 2) task,
                        if (tab != 4) event,
                      ].indexed)
                        _Rise(
                          i,
                          ListTile(
                            minTileHeight: 72,
                            titleAlignment: ListTileTitleAlignment.center,
                            contentPadding: const EdgeInsets.symmetric(
                              horizontal: 8,
                            ),
                            leading: Container(
                              width: 48,
                              height: 48,
                              alignment: Alignment.center,
                              decoration: BoxDecoration(
                                color: accent.withValues(
                                  alpha: dark ? .15 : .1,
                                ),
                                borderRadius: BorderRadius.circular(16),
                              ),
                              child: PhosphorIcon(
                                icon,
                                size: 26,
                                color: accent,
                              ),
                            ),
                            title: Text(label, style: _homeText(18)),
                            subtitle: label == 'Task'
                                ? null
                                : Text(
                                    DateFormat('EEE, d MMM').format(
                                      label == 'Activity' &&
                                              selectedDay.isAfter(now())
                                          ? now()
                                          : selectedDay,
                                    ),
                                  ),
                            trailing: const PhosphorIcon(
                              PhosphorIconsBold.arrowUpRight,
                              size: 17,
                            ),
                            onTap: () => Navigator.pop(c, label),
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
    if (!mounted) return;
    setState(() => creating = false);
    if (choice == 'Activity') return add();
    if (choice == 'Task') return editTask();
    if (choice == 'Event') return editEvent();
  }

  Future<void> editEvent([RowData? event, DateTime? dayOverride]) async {
    final saved = await Navigator.push(
      context,
      workPage<RowData>(
        EventForm(
          face: face,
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
    final target = !attends(saved) || (tab == 0 && events) ? 0 : 4;
    preparePage(target);
    setState(() {
      agendaDay = DateUtils.isSameDay(day, now()) ? null : day;
      calendarProject = null;
      timelineTypes.clear();
      timelineMembers.clear();
      if (target == 0) {
        tab = 0;
        events = true;
      } else {
        tab = 4;
      }
      query = '';
    });
    _rememberTab();
    notify(
      context,
      event == null ? 'Event created' : 'Event updated',
      kind: Notice.success,
    );
    await load();
  }

  Future<void> add({
    RowData? task,
    RowData? invitation,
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
          day: invitation?['date'] ?? activity?['date'] ?? dateKey(day),
          invitation: invitation,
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
    preparePage(0);
    setState(() {
      logDay = saved == dateKey(now()) ? null : DateTime.parse(saved);
      events = false;
      query = '';
      tab = 0;
    });
    _rememberTab();
    notify(context, 'Activity saved', kind: Notice.success);
    await load();
  }

  bool submitting = false;
  Future<void> submit() async {
    if (loading || submitting || !canSubmitDay(report)) return;
    final snapshot = report;
    final rows = activities;
    await workSheet<void>(
      context,
      'Daily recap',
      (_) => _DailyRecap(snapshot, rows, () async {
        if (!mounted || submitting) return false;
        setState(() => submitting = true);
        try {
          final saved = await api(
            'day-reports?date=${snapshot['date']}',
            method: 'POST',
            body: {
              'action': 'submit',
              'member': snapshot['member'],
              'version': snapshot['version'],
            },
          );
          if (mounted &&
              date == snapshot['date'] &&
              report['version'] == snapshot['version']) {
            setState(() => report = saved);
          }
          return true;
        } catch (e) {
          if (mounted) notify(context, message(e), kind: Notice.error);
          return false;
        } finally {
          if (mounted) {
            setState(() => submitting = false);
            unawaited(load());
          }
        }
      }),
      scrollable: false,
    );
  }

  Future<void> pager() async {
    await Navigator.push(context, workPage<void>(const PagerHealth()));
    if (mounted) health();
  }

  Widget heading(String text) => Padding(
    padding: const EdgeInsets.only(top: 16, bottom: 8),
    child: Text(text, style: _display(24)),
  );
  ColorScheme get colors => Theme.of(context).colorScheme;
  Widget empty(String text) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 16),
    child: Column(
      children: [
        _art('orbi-rest', height: 104),
        const SizedBox(height: 8),
        Text(
          text,
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontWeight: FontWeight.w600,
            fontSize: 17,
            letterSpacing: -.35,
          ),
        ),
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

  Widget orbitHeading(String title, {String? pose, Widget? planet}) => Row(
    children: [
      if (pose != null) ...[
        SizedBox.square(
          dimension: 48,
          child: AnimatedSwitcher(
            duration: motion(context),
            child: SizedBox.expand(key: ValueKey(pose), child: _Orbi(pose)),
          ),
        ),
        const SizedBox(width: 8),
      ],
      Expanded(child: Text(title, style: _homeText(26))),
      ?planet,
    ],
  );

  Widget eventTile(RowData r) {
    final start = local(r['start']);
    final active = covers(r, now());
    final ink = active ? _recoveryColor(colors) : colors.primary;
    return Panel(
      Row(
        children: [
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
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  '${start.day}',
                  style: times.copyWith(
                    color: ink,
                    fontSize: 23,
                    height: 1.05,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${active ? 'Now · ' : ''}${r['allDay'] == true ? 'All day' : '${clock(r['start'])} – ${DateUtils.isSameDay(start, local(r['end'])) ? clock(r['end']) : stamp(r['end'])}'}',
                  style: times.copyWith(
                    fontWeight: FontWeight.w600,
                    color: ink,
                    fontSize: 13,
                  ),
                ),
                const SizedBox(height: 4),
                Text(r['title'], style: _display(19)),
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

  Future<void> previewTask(RowData task) => workSheet<void>(
    context,
    task['title'],
    (_) => _TaskPreview(this, task),
    scrollable: false,
  );

  Future<void> details(
    RowData r, {
    bool event = false,
    BuildContext? origin,
  }) async {
    WidgetBuilder live(Widget Function(BuildContext, RowData) build) {
      if (!event) return (c) => build(c, r);
      return (c) => ListenableBuilder(
        listenable: snapshotTime,
        builder: (context, _) {
          final latest = schedule.where((e) => e['id'] == r['id']).firstOrNull;
          if (latest == null ||
              (latest['version'] ?? 0) < (r['version'] ?? 0)) {
            return build(context, r);
          }
          return build(context, latest);
        },
      );
    }

    Widget note(RowData r, String field, String label) {
      final value = _journalText(r[field]?.toString());
      final required = field == 'followUp' && r['required'] == true;
      if (value.isEmpty && !required) return const SizedBox.shrink();
      return Padding(
        padding: const EdgeInsets.only(top: 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              required ? 'Follow-up required' : label,
              style: _homeText(16, color: required ? colors.error : null),
            ),
            if (value.isNotEmpty) ...[
              const SizedBox(height: 4),
              SelectableText(
                value,
                style: const TextStyle(fontSize: 16, height: 1.5),
              ),
            ],
          ],
        ),
      );
    }

    await workSheet<void>(
      context,
      r['title'],
      live(
        (c, r) => Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (event) _EventSummary(this, r) else _ActivitySummary(this, r),
            note(r, 'result', 'Result'),
            note(r, 'followUp', 'Follow-up'),
            note(r, 'description', 'Description'),
            note(r, 'ticket', 'Ticket or reference'),
            note(r, 'request', 'Request'),
            note(r, 'performed', 'Work performed'),
            if (event)
              OutlinedButton.icon(
                icon: const PhosphorIcon(PhosphorIconsDuotone.notebook),
                label: const Text('Minutes of Meeting'),
                onPressed: () =>
                    Navigator.push(c, workPage<void>(MinutesPreview(r))),
              ),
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
            if ((r['links'] ?? []).isNotEmpty || (r['files'] ?? []).isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 16, bottom: 8),
                child: Text('Attachments', style: _homeText(16)),
              ),
            for (final link in r['links'] ?? []) SelectableText(link),
            for (final f in r['files'] ?? []) _Attachment(f),
          ],
        ),
      ),
      icon: event
          ? PhosphorIconsDuotone.calendarDots
          : PhosphorIconsDuotone.notebook,
      footer: !event && !admin && r['member'] != me['id']
          ? null
          : live((c, r) {
              final editable = admin || r['organizer'] == me['id'];
              if (!event) {
                return SizedBox(
                  width: double.infinity,
                  child: FilledButton.icon(
                    icon: const PhosphorIcon(
                      PhosphorIconsDuotone.notePencil,
                      size: 20,
                    ),
                    label: const Text('Edit activity'),
                    onPressed: () {
                      Navigator.pop(c);
                      if (origin != null &&
                          origin.mounted &&
                          ModalRoute.of(origin) is ModalBottomSheetRoute) {
                        Navigator.pop(origin);
                      }
                      add(activity: r);
                    },
                  ),
                );
              }
              final edit = IconButton.filledTonal(
                tooltip: 'Edit event',
                style: IconButton.styleFrom(minimumSize: const Size.square(52)),
                icon: const PhosphorIcon(PhosphorIconsDuotone.notePencil),
                onPressed: () {
                  Navigator.pop(c);
                  editEvent(r);
                },
              );
              final log =
                  attends(r) &&
                  dateKey(local(r['start'])).compareTo(dateKey(now())) <= 0;
              void discuss() {
                Navigator.pop(c);
                discussion('schedules', r, editable);
              }

              const chat = PhosphorIcon(PhosphorIconsDuotone.chatCircle);
              if (!log) {
                return Row(
                  children: [
                    if (editable) ...[edit, const SizedBox(width: 8)],
                    Expanded(
                      child: FilledButton.tonalIcon(
                        icon: chat,
                        onPressed: discuss,
                        label: const Text('Discussion & files'),
                      ),
                    ),
                  ],
                );
              }
              return Row(
                children: [
                  IconButton.filledTonal(
                    tooltip: 'Discussion & files',
                    onPressed: discuss,
                    icon: chat,
                    style: IconButton.styleFrom(
                      minimumSize: const Size.square(52),
                    ),
                  ),
                  const SizedBox(width: 8),
                  if (editable) ...[edit, const SizedBox(width: 8)],
                  Expanded(
                    child: FilledButton.icon(
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xff00665e),
                        foregroundColor: Colors.white,
                      ),
                      icon: const PhosphorIcon(PhosphorIconsDuotone.notebook),
                      onPressed: () {
                        Navigator.pop(c);
                        add(event: r);
                      },
                      label: const Text('Log activity'),
                    ),
                  ),
                ],
              );
            }),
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
  List<Widget> allEvents() => [
    Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      child: Text('All events', style: _display(32)),
    ),
    Align(
      alignment: Alignment.centerLeft,
      child: TextButton.icon(
        onPressed: () => setState(() {
          events = false;
          query = '';
        }),
        icon: const PhosphorIcon(PhosphorIconsBold.arrowLeft),
        label: const Text('Back to my day'),
      ),
    ),
    TextField(
      textInputAction: TextInputAction.search,
      decoration: const InputDecoration(
        prefixIcon: PhosphorIcon(PhosphorIconsBold.magnifyingGlass),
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
  ];

  List<Widget> journal(DateTime day) {
    final combined = homeLayout == _HomeLayout.agenda;
    final entries = dayLog(day, activities, myEvents);
    final due = tasks.where((t) => t['end'] == date);
    final deadlines = tasks.where(
      (t) =>
          t['status'] != 'Done' &&
          t['end'] != date &&
          t['end'].compareTo(dateKey(DateUtils.addDaysToDate(day, 7))) <= 0,
    );
    return [
      const SizedBox(height: 16),
      Row(
        children: [
          Expanded(
            child: Text(combined ? 'Agenda' : 'Work log', style: _homeText(21)),
          ),
          TextButton(
            onPressed: () => setState(() {
              events = true;
              query = '';
            }),
            child: const Text('All events'),
          ),
        ],
      ),
      if (activities.isEmpty && ready)
        Padding(
          padding: const EdgeInsets.only(top: 8, bottom: 4),
          child: _EmptyDay(this, day),
        ),
      for (final entry in entries)
        if (combined || !entry.event)
          _AgendaEntry(this, entry.row, entry.event, day),
      if (homeLayout != _HomeLayout.focus && canSubmitDay(report)) ...[
        const SizedBox(height: 16),
        FilledButton.icon(
          onPressed: loading || submitting ? null : submit,
          icon: const PhosphorIcon(PhosphorIconsBold.paperPlaneTilt),
          label: const Text('Submit daily report'),
        ),
      ],
      if (!combined && entries.any((entry) => entry.event)) ...[
        const SizedBox(height: 24),
        Text('Schedule', style: _homeText(21)),
        for (final entry in entries)
          if (entry.event) _AgendaEntry(this, entry.row, true, day),
      ],
      if (due.isNotEmpty) ...[
        const SizedBox(height: 24),
        Text('Tasks due', style: _homeText(21)),
        for (final task in due)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: _Deadline(this, task),
          ),
      ],
      if (logDay == null && deadlines.isNotEmpty)
        ExpansionTile(
          tilePadding: EdgeInsets.zero,
          shape: const Border(),
          collapsedShape: const Border(),
          title: Text(
            'Upcoming & overdue · ${deadlines.length}',
            style: _homeText(19),
          ),
          children: [
            for (final t in deadlines)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: _Deadline(this, t),
              ),
          ],
        ),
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
    Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      child: orbitHeading(
        'Alerts',
        pose: history ? 'orbi-logbook' : 'orbi-dispatch',
        planet: _HeaderPlanet(this, 1, 'alerts-planet'),
      ),
    ),
    Row(
      children: [
        Expanded(
          child: _Segment(
            'Active',
            'History',
            history,
            loading ? null : (s) => showAlerts(alertFilters, past: s),
          ),
        ),
        const SizedBox(width: 8),
        IconButton(
          tooltip: 'Search & filter',
          onPressed: loading ? null : filterAlerts,
          style: IconButton.styleFrom(
            backgroundColor: colors.primary.withValues(alpha: .09),
            foregroundColor: colors.primary,
            minimumSize: const Size.square(48),
          ),
          icon: Badge.count(
            count: alertFilters.length,
            isLabelVisible: alertFilters.isNotEmpty,
            child: const PhosphorIcon(PhosphorIconsDuotone.funnel),
          ),
        ),
      ],
    ),
    if (alertFilters.isNotEmpty)
      Wrap(
        spacing: 8,
        children: [
          for (final f in alertFilters.entries)
            InputChip(
              label: Text(switch (f.key) {
                'project' => project(f.value),
                'responder' => name(f.value),
                'ack' => f.value == 'owned' ? 'Acknowledged' : 'Unclaimed',
                _ => f.value,
              }, overflow: TextOverflow.ellipsis),
              onDeleted: loading
                  ? null
                  : () => showAlerts({...alertFilters}..remove(f.key)),
            ),
        ],
      ),
    Padding(
      padding: const EdgeInsets.only(top: 8, bottom: 16),
      child: Wrap(
        spacing: 12,
        runSpacing: 8,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Text(
            history
                ? 'Recovered incidents'
                : alertFilters.isNotEmpty
                ? 'Filtered incidents'
                : count == 0 && alerts.isNotEmpty
                ? 'Muted incidents'
                : count == 0
                ? 'No active incidents'
                : '$count active ${count == 1 ? 'incident' : 'incidents'}',
            style: _homeText(20),
          ),
          if (!history && alerts.isNotEmpty) ...[
            if (page > 1 || more)
              Text(
                'This page',
                style: _homeText(14, color: colors.onSurfaceVariant),
              ),
            for (final level in ['P1', 'P2', 'P3', 'P4'])
              if (alerts.any((r) => r['severity'] == level))
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Severity(level),
                    const SizedBox(width: 4),
                    Text(
                      '${alerts.where((r) => r['severity'] == level).length}',
                      style: _homeText(16),
                    ),
                  ],
                ),
          ],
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
    if (alerts.isEmpty && loading) const _LoadingRows(),
    if (alerts.isEmpty && !loading && error == null)
      if (history || alertFilters.isNotEmpty)
        empty(
          alertFilters.isNotEmpty
              ? 'No matching incidents'
              : 'No recovered incidents',
        )
      else ...[
        Material(
          color: colors.surface,
          borderRadius: BorderRadius.circular(20),
          clipBehavior: Clip.antiAlias,
          child: ListTile(
            contentPadding: const EdgeInsets.symmetric(
              horizontal: 16,
              vertical: 8,
            ),
            leading: CircleAvatar(
              backgroundColor: colors.primary.withValues(alpha: .1),
              child: PhosphorIcon(
                PhosphorIconsDuotone.broadcast,
                color: colors.primary,
              ),
            ),
            title: Text(
              'Pager · ${pagerStatus(device)}',
              style: _homeText(
                17,
                color: pagerStatus(device) == 'Connected'
                    ? _recoveryColor(colors)
                    : colors.error,
              ),
            ),
            subtitle: Text(
              (device['lastSync'] ?? 0) > 0
                  ? 'Last check ${DateFormat.Hms().format(DateTime.fromMillisecondsSinceEpoch(device['lastSync']))}'
                  : 'Check delivery and sound settings',
            ),
            trailing: const PhosphorIcon(
              PhosphorIconsBold.caretRight,
              size: 17,
            ),
            onTap: pager,
          ),
        ),
        if ((recovered ?? []).isNotEmpty) ...[
          const SizedBox(height: 24),
          Text('Latest recoveries', style: _homeText(20)),
          const SizedBox(height: 8),
          Material(
            color: colors.surface,
            borderRadius: BorderRadius.circular(20),
            clipBehavior: Clip.antiAlias,
            child: Column(
              children: [
                for (final r in recovered!)
                  ListTile(
                    leading: Severity(r['severity']),
                    title: Text(r['source'], style: _homeText(16)),
                    subtitle: Text(
                      'Recovered · ${stamp(r['recoveredAt'])}',
                      style: _homeText(13, color: _recoveryColor(colors)),
                    ),
                    trailing: const PhosphorIcon(
                      PhosphorIconsBold.caretRight,
                      size: 15,
                    ),
                    onTap: () => incident(r['id']),
                  ),
              ],
            ),
          ),
        ],
        const SizedBox(height: 24),
        Text('Standby right now', style: _homeText(20)),
        const SizedBox(height: 8),
        if (!roster.any((r) => covers(r, now())))
          Text(
            'No active shifts',
            style: _homeText(15, color: colors.onSurfaceVariant),
          ),
        for (final r in roster.where((r) => covers(r, now())))
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(name(r['member'])),
            subtitle: Text(
              '${project(r['project'])} · until ${stamp(r['end'])}',
            ),
            leading: face(r['member']),
            trailing: const PhosphorIcon(
              PhosphorIconsBold.caretRight,
              size: 15,
            ),
            onTap: () => shiftSheet(r),
          ),
        SheetOption(
          'View team roster',
          PhosphorIconsDuotone.usersThree,
          () => selectTab(3),
        ),
      ],
    for (final r in alerts)
      Panel(
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 8,
              runSpacing: 4,
              children: [
                Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Severity(r['severity']),
                    if (r['muteUntil'] != null &&
                        local(r['muteUntil']).isAfter(now()))
                      const StatusTag('Muted')
                    else if (history)
                      StatusTag(
                        r['closedAt'] == null ? 'Recovered' : 'Closed',
                        color: _recoveryColor(colors),
                      )
                    else if (r['responder'] != null)
                      StatusTag('Acknowledged', color: colors.primary)
                    else
                      StatusTag('Needs ACK', color: colors.error),
                  ],
                ),
                Text(
                  stamp(r['openedAt']),
                  style: _homeText(
                    13,
                    color: colors.onSurfaceVariant,
                  ).copyWith(fontFeatures: times.fontFeatures),
                ),
              ],
            ),
            const SizedBox(height: 16),
            Text(r['source'], style: _homeText(20)),
            const SizedBox(height: 8),
            Text(
              [
                project(r['project']),
                if (r['title'] != r['source']) incidentTitle(r, r['source']),
              ].join(' · '),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: _homeText(14, color: colors.onSurfaceVariant),
            ),
            if (!history && r['responder'] == null && r['deadline'] != null)
              _SlaClock(local(r['deadline']), urgent: r['severity'] == 'P1')
            else
              const SizedBox(height: 16),
            Row(
              children: [
                if (!history && r['responder'] != null)
                  face(r['responder'])
                else
                  PhosphorIcon(
                    history
                        ? PhosphorIconsDuotone.checkCircle
                        : PhosphorIconsDuotone.timer,
                    size: 19,
                    color: history ? _recoveryColor(colors) : colors.primary,
                  ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    history
                        ? '${r['closedAt'] == null ? 'Recovered' : 'Closed'} · ${stamp(r['recoveredAt'])}'
                        : r['responder'] == null
                        ? r['deadline'] == null
                              ? 'Unclaimed'
                              : 'Unclaimed · Due ${stamp(r['deadline'])}'
                        : name(r['responder']),
                    style: _homeText(
                      14,
                      color: history
                          ? _recoveryColor(colors)
                          : colors.onSurface,
                    ).copyWith(fontFeatures: times.fontFeatures),
                  ),
                ),
                const PhosphorIcon(PhosphorIconsBold.caretRight, size: 15),
              ],
            ),
          ],
        ),
        key: ValueKey(r['id']),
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

  Widget taskTile(RowData t) => _Assignment(this, t);

  List<Widget> taskList() {
    final today = dateKey(now());
    final scope = (teamTasks ? projectTasks : tasks)
        .where(
          (t) =>
              '${t['title']} ${project(t['project'])} ${name(t['assignee'])} ${t['priority']} ${t['status']}'
                  .toLowerCase()
                  .contains(query),
        )
        .toList();
    bool matches(RowData t, String label) => switch (label) {
      'Open' => t['status'] != 'Done',
      'Overdue' => t['status'] != 'Done' && t['end'].compareTo(today) < 0,
      'Today' => t['status'] != 'Done' && t['end'] == today,
      _ => t['status'] == label,
    };
    final rows = scope.where((t) => matches(t, taskFilter)).toList();
    final compactTasks =
        MediaQuery.sizeOf(context).width < 392 ||
        MediaQuery.textScalerOf(context).scale(16) > 17;
    final assignments = _Segment(
      'Mine',
      'Team',
      teamTasks,
      (v) => setState(() => teamTasks = v),
    );
    return [
      ListenableBuilder(
        listenable: pages,
        builder: (context, child) => CustomPaint(
          painter: MediaQuery.highContrastOf(context)
              ? null
              : _TwilightPlanet(
                  Theme.of(context).colorScheme,
                  compactTasks,
                  artProgress(pagePosition, 2),
                ),
          child: child,
        ),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  const SizedBox(
                    width: 56,
                    height: 48,
                    child: _Orbi('orbi-service'),
                  ),
                  const SizedBox(width: 8),
                  Expanded(child: Text('Tasks', style: _homeText(26))),
                  if (!compactTasks) SizedBox(width: 152, child: assignments),
                  const SizedBox(width: 8),
                  IconButton(
                    color: colors.primary,
                    style: IconButton.styleFrom(
                      backgroundColor: colors.primary.withValues(alpha: .09),
                      minimumSize: const Size.square(48),
                    ),
                    tooltip: searchingTasks
                        ? 'Close task search'
                        : 'Search tasks',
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
              const SizedBox(height: 16),
              if (compactTasks) assignments,
              if (searchingTasks)
                TextField(
                  autofocus: true,
                  textInputAction: TextInputAction.search,
                  decoration: const InputDecoration(
                    hintText: 'Search tasks or projects',
                    prefixIcon: PhosphorIcon(
                      PhosphorIconsBold.magnifyingGlass,
                      size: 18,
                    ),
                  ),
                  onChanged: (s) =>
                      setState(() => query = s.trim().toLowerCase()),
                ),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Padding(
                  padding: const EdgeInsets.only(top: 8, bottom: 16),
                  child: Row(
                    children: [
                      for (final option in [
                        'Open',
                        'Today',
                        'Overdue',
                        ..._taskStates,
                      ])
                        _FilterCount(
                          option,
                          scope.where((t) => matches(t, option)).length,
                          taskFilter == option,
                          () => setState(() => taskFilter = option),
                        ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
      if (rows.isEmpty)
        empty(
          query.isNotEmpty
              ? 'No matching tasks'
              : switch (taskFilter) {
                  'Open' => 'No open tasks',
                  'Today' => 'Nothing due today',
                  'Overdue' => 'No overdue tasks',
                  _ => 'No tasks in $taskFilter',
                },
        ),
      for (final row in rows)
        _Assignment(this, row, board: true, key: ValueKey(row['id'])),
    ];
  }

  bool canHandover(RowData s) =>
      admin || s['creator'] == me['id'] || s['member'] == me['id'];

  Widget shiftTile(RowData s) {
    final at = now(), start = local(s['start']), end = local(s['end']);
    final active = covers(s, at);
    final sameDay = DateUtils.isSameDay(start, end);
    final date = DateFormat('EEE, d MMM');
    return Panel(
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 4,
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              StatusTag(
                active
                    ? 'On duty'
                    : !end.isAfter(at)
                    ? 'Past'
                    : s['member'] == me['id']
                    ? 'Primary'
                    : s['backup'] == me['id']
                    ? 'Backup'
                    : 'Scheduled',
              ),
              Text(
                s['category'],
                style: _homeText(13, color: colors.onSurfaceVariant),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Text(project(s['project']), style: _homeText(20)),
          const SizedBox(height: 8),
          detailLine(
            PhosphorIconsDuotone.clock,
            sameDay
                ? '${date.format(start)} · ${clock(s['start'])} – ${clock(s['end'])}'
                : '${stamp(s['start'])} – ${stamp(s['end'])}',
          ),
          if (active) ...[
            const SizedBox(height: 12),
            _Segments(
              at.difference(start).inSeconds,
              end.difference(start).inSeconds,
              accent: _recoveryColor(colors),
            ),
          ],
          const SizedBox(height: 16),
          dutyPerson(s['member'], 'Primary'),
          const SizedBox(height: 8),
          dutyPerson(s['backup'], 'Backup'),
          if ((s['notes'] ?? '').isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 16),
              child: Text(
                s['notes'],
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(height: 1.45, color: colors.onSurfaceVariant),
              ),
            ),
          if (canHandover(s))
            Align(
              alignment: Alignment.centerRight,
              child: TextButton.icon(
                onPressed: () => handover(s),
                icon: const PhosphorIcon(
                  PhosphorIconsDuotone.notePencil,
                  size: 18,
                ),
                label: const Text('Edit handover'),
              ),
            ),
        ],
      ),
      tap: () => shiftSheet(s),
    );
  }

  Future<void> handover(RowData shift) async {
    String notes = shift['notes'] ?? '';
    bool saving = false;
    final saved = await workSheet<bool>(
      context,
      'Shift handover',
      (c) => StatefulBuilder(
        builder: (context, update) => Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Flexible(
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    dutyTime(shift),
                    const SizedBox(height: 12),
                    dutyPerson(shift['member'], 'Primary'),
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
                  ],
                ),
              ),
            ),
            const SizedBox(height: 8),
            FilledButton.icon(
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
              icon: const PhosphorIcon(PhosphorIconsDuotone.notePencil),
              label: Text(saving ? 'Saving…' : 'Save handover'),
            ),
          ],
        ),
      ),
      icon: PhosphorIconsDuotone.shieldCheck,
      scrollable: false,
    );
    if (mounted && saved == true) await load();
  }

  Widget dutyPerson(String? id, String role) => Row(
    children: [
      if (id != null)
        face(id)
      else
        const SizedBox.square(
          dimension: 32,
          child: PhosphorIcon(PhosphorIconsDuotone.userCircle),
        ),
      const SizedBox(width: 12),
      Expanded(child: Text('$role · ${name(id)}', style: _homeText(15))),
    ],
  );

  String dutyPhase(List<RowData> rows, DateTime at) {
    if (rows.any((r) => r['status'] != 'Completed' && covers(r, at))) {
      return 'Now';
    }
    if (rows.every((r) => r['status'] == 'Completed')) return 'Completed';
    return local(rows.first['start']).isAfter(at) ? 'Later' : 'Past';
  }

  Widget dutyTime(RowData row) {
    final start = local(row['start']), end = local(row['end']);
    final allDay = row['allDay'] == true;
    final last = allDay ? end.subtract(const Duration(microseconds: 1)) : end;
    final date = DateFormat('EEE, d MMM');
    final range = DateUtils.isSameDay(start, last)
        ? date.format(start)
        : '${date.format(start)} – ${date.format(last)}';
    final phase = dutyPhase([row], now());
    final dark = colors.brightness == Brightness.dark;
    final ink = dark ? const Color(0xffffbd91) : const Color(0xff963709);
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: dark ? const Color(0xff3c2119) : const Color(0xffffede0),
        borderRadius: BorderRadius.circular(24),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 4,
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(range, style: _homeText(14)),
              StatusTag(
                phase,
                color: phase == 'Now' ? _recoveryColor(colors) : ink,
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        allDay
                            ? 'All day'
                            : '${clock(row['start'])} – ${clock(row['end'])}',
                        style: _homeText(
                          26,
                          color: ink,
                        ).copyWith(fontFeatures: times.fontFeatures),
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      [
                        if (!allDay) _duration(end.difference(start).inMinutes),
                        tz.local.name,
                      ].join(' · '),
                      style: _homeText(14),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              const SizedBox(
                width: 64,
                height: 56,
                child: _Orbi('orbi-survey'),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Future<void> shiftSheet(RowData shift) => workSheet<void>(
    context,
    project(shift['project']),
    (_) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        dutyTime(shift),
        const SizedBox(height: 16),
        Text(shift['category'], style: _homeText(18)),
        const SizedBox(height: 12),
        dutyPerson(shift['member'], 'Primary'),
        const SizedBox(height: 12),
        dutyPerson(shift['backup'], 'Backup'),
        if ((shift['notes'] ?? '').isNotEmpty) ...[
          const SizedBox(height: 16),
          SelectableText(shift['notes']),
        ],
      ],
    ),
    icon: PhosphorIconsDuotone.shieldCheck,
    footer: !canHandover(shift)
        ? null
        : (c) => SizedBox(
            width: double.infinity,
            child: FilledButton.icon(
              onPressed: () {
                Navigator.pop(c);
                handover(shift);
              },
              icon: const PhosphorIcon(PhosphorIconsDuotone.notePencil),
              label: const Text('Edit handover'),
            ),
          ),
  );

  Set<String> dutyFields(RowData r) {
    final p = projects.where((p) => p['id'] == r['project']).firstOrNull;
    return <String>{
      r['location'] ?? '',
      r['client'] ?? '',
      p?['client'] ?? '',
      p?['name'] ?? '',
      r['title'] ?? '',
      r['type'] ?? r['status'],
    }..remove('');
  }

  Widget dutyPeople(Set<String> people) => Wrap(
    spacing: 12,
    runSpacing: 8,
    children: [
      for (final id in people)
        Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            face(id),
            const SizedBox(width: 6),
            Flexible(child: Text(name(id), style: _homeText(15))),
          ],
        ),
    ],
  );

  Future<void> agendaSheet(
    List<RowData> rows, {
    String? member,
    List<String> shiftsNow = const [],
  }) {
    final events = rows.where((r) => r['type'] != null).toList();
    final title = member != null
        ? name(member)
        : rows.first['status'] == 'Onsite' ||
              rows.first['type'] == 'Onsite Visit'
        ? 'Onsite visit'
        : rows.first['status'] as String;
    Future<void> openEvent(BuildContext c) async {
      final event = events.length == 1
          ? events.single
          : await workSheet<RowData>(
              c,
              'Choose event',
              (picker) => Column(
                children: [
                  for (final r in events)
                    SheetOption(
                      '${clock(r['start'])} · ${r['title']}',
                      PhosphorIconsDuotone.calendarDots,
                      () => Navigator.pop(picker, r),
                    ),
                ],
              ),
            );
      if (!c.mounted || event == null) return;
      Navigator.pop(c);
      details(event, event: true);
    }

    Widget entry(RowData r) {
      final onsite = r['type'] == 'Onsite Visit' || r['status'] == 'Onsite';
      final fields = dutyFields(r);
      if (onsite && fields.length > 1) fields.remove(r['type'] ?? r['status']);
      final people = r['member'] == null ? attendees(r) : <String>{r['member']};
      final notes = {_journalText(r['description']), _journalText(r['notes'])}
        ..remove('');
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          dutyTime(r),
          const SizedBox(height: 16),
          Row(
            children: [
              PhosphorIcon(
                onsite
                    ? PhosphorIconsDuotone.mapPin
                    : PhosphorIconsDuotone.calendarDots,
                size: 22,
                color: colors.primary,
              ),
              const SizedBox(width: 8),
              Expanded(child: Text(fields.first, style: _homeText(20))),
            ],
          ),
          if (fields.length > 1) ...[
            const SizedBox(height: 6),
            Text(
              fields.skip(1).join(' · '),
              style: _homeText(15, color: colors.onSurfaceVariant),
            ),
          ],
          if ((onsite || member == null) && people.isNotEmpty) ...[
            const SizedBox(height: 16),
            Text(
              onsite ? 'Engineers · ${people.length}' : 'Team member',
              style: _homeText(16),
            ),
            const SizedBox(height: 8),
            dutyPeople(people),
          ],
          for (final note in notes) ...[
            const SizedBox(height: 12),
            SelectableText(
              note,
              style: const TextStyle(fontSize: 16, height: 1.5),
            ),
          ],
        ],
      );
    }

    return workSheet<void>(
      context,
      title,
      (_) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final shift in shiftsNow)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: detailLine(PhosphorIconsDuotone.shieldCheck, shift),
            ),
          if (rows.length > 1)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(
                '${rows.length} entries',
                style: _homeText(15, color: colors.onSurfaceVariant),
              ),
            ),
          for (final (i, r) in rows.indexed) ...[
            if (i > 0) const Divider(height: 32),
            entry(r),
          ],
        ],
      ),
      icon: member == null
          ? PhosphorIconsDuotone.mapPin
          : PhosphorIconsDuotone.userCircle,
      footer: events.isEmpty
          ? null
          : (c) => SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                onPressed: () => openEvent(c),
                icon: const PhosphorIcon(PhosphorIconsDuotone.calendarDots),
                label: const Text('Open event'),
              ),
            ),
    );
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
    final visits = groupVisits(
      [
        ...availability,
        ...schedule,
      ].where((r) => onsite(r) && onDay(r, at)).toList()..sort(by('start')),
    );
    final onsiteNow = members.where((u) => priority(u) == 0).length;

    Widget sectionTitle(String title) => Padding(
      padding: const EdgeInsets.only(top: 16, bottom: 8),
      child: Text(title, style: _homeText(21)),
    );

    Widget stop(List<RowData> rows) {
      final r = rows.first;
      final fields = dutyFields(r);
      final ids = <String>{
        for (final row in rows)
          if (row['member'] == null) ...attendees(row) else row['member'],
      };
      final title = fields.first;
      final secondary = rows.length > 1
          ? '${rows.length} entries'
          : fields
                .skip(1)
                .where((s) => !onsite(r) || s != (r['type'] ?? r['status']))
                .join(' · ');
      final start = local(r['start']), end = local(r['end']);
      final phase = dutyPhase(rows, at);
      final accent = phase == 'Now' ? _recoveryColor(colors) : colors.primary;
      final span = r['allDay'] == true
          ? 'All day'
          : '${DateUtils.isSameDay(start, at) ? clock(r['start']) : stamp(r['start'])} – ${DateUtils.isSameDay(end, at) ? clock(r['end']) : stamp(r['end'])}';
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
                  fontSize: 13,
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
              Text(title, style: _homeText(18)),
              if (secondary.isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(
                  secondary,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: colors.onSurfaceVariant,
                    fontSize: 13,
                    height: 1.4,
                  ),
                ),
              ],
              if (ids.isNotEmpty) ...[
                const SizedBox(height: 8),
                dutyPeople(ids),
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
      return ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 16),
        minVerticalPadding: 8,
        horizontalTitleGap: 16,
        leading: face(id),
        title: Text(u['name'], style: _homeText(17)),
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
                style: TextStyle(fontSize: 13, color: colors.onSurfaceVariant),
              ),
          ],
        ),
        trailing: rows.isEmpty
            ? null
            : const PhosphorIcon(PhosphorIconsBold.caretRight, size: 15),
        onTap: rows.isEmpty
            ? null
            : () => agendaSheet(rows, member: id, shiftsNow: shiftsNow),
      );
    }

    return [
      Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 8,
        children: [
          sectionTitle(
            '${DateFormat('EEE, d MMM').format(at)} · ${visits.length} ${visits.length == 1 ? 'visit' : 'visits'}',
          ),
          Text(
            '$onsiteNow onsite now',
            style: _homeText(14, color: colors.onSurfaceVariant),
          ),
        ],
      ),
      if (visits.isEmpty)
        empty('No onsite visits today')
      else
        for (final (i, group) in visits.indexed)
          Stack(
            children: [
              if (i != visits.length - 1)
                Positioned(
                  left: 15,
                  top: 40,
                  bottom: 0,
                  child: VerticalDivider(
                    width: 2,
                    thickness: 2,
                    color: colors.outlineVariant,
                  ),
                ),
              if (i != 0)
                Positioned(
                  left: 15,
                  top: 0,
                  height: 24,
                  child: VerticalDivider(
                    width: 2,
                    thickness: 2,
                    color: colors.outlineVariant,
                  ),
                ),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: const EdgeInsets.only(top: 16, right: 8),
                    child: CircleAvatar(
                      radius: 16,
                      backgroundColor: group.any(current)
                          ? _sun
                          : colors.primary,
                      foregroundColor: group.any(current)
                          ? _ink
                          : colors.onPrimary,
                      child: const PhosphorIcon(
                        PhosphorIconsFill.mapPin,
                        size: 18,
                      ),
                    ),
                  ),
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Material(
                        color: colors.surface,
                        elevation: 2,
                        shadowColor: const Color(0x3321184d),
                        borderRadius: BorderRadius.circular(20),
                        clipBehavior: Clip.antiAlias,
                        child: InkWell(
                          onTap: () => agendaSheet(group),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 16),
                            child: stop(group),
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
      if (members.isNotEmpty)
        SheetOption(
          'Team availability',
          PhosphorIconsDuotone.usersThree,
          () => workSheet<void>(
            context,
            'Team · $time',
            (_) => Column(children: [for (final u in members) member(u)]),
            icon: PhosphorIconsDuotone.usersThree,
          ),
        ),
      sectionTitle('Standby roster'),
      if (!roster.any((s) => local(s['end']).isAfter(at)))
        Text(
          'No upcoming shifts',
          style: _homeText(15, color: colors.onSurfaceVariant),
        ),
      ...roster.where((s) => local(s['end']).isAfter(at)).map(shiftTile),
    ];
  }

  void pickAgenda(DateTime d) {
    setState(() => agendaDay = DateUtils.isSameDay(d, now()) ? null : d);
  }

  Iterable<RowData> get upcomingShifts =>
      shifts.where((s) => local(s['end']).isAfter(now()));

  List<Widget> content(int index) => switch (index) {
    0 => allEvents(),
    1 => alertList(),
    2 => taskList(),
    3 => [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
        child: orbitHeading(
          'On duty',
          pose: teamDuty ? 'orbi-lookout' : 'orbi-salute',
          planet: _HeaderPlanet(this, 3, 'duty-planet'),
        ),
      ),
      _Segment(
        'Team onsite',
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
            'View team onsite',
            PhosphorIconsDuotone.usersThree,
            () => setState(() => teamDuty = true),
          ),
        ],
        ...upcomingShifts.map(shiftTile),
      ],
    ],
    _ => const [],
  };
  Widget workspacePage(int index) {
    if (needsUpdate && index != 1) {
      return Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(24, 16, 24, 90),
          child: Column(
            children: [
              _art('orbi-service', height: 112),
              const SizedBox(height: 12),
              Text('Update required', style: _display(24)),
              const SizedBox(height: 8),
              const Text(
                'Update Orbitail to continue working. Alerts and pager actions are still available.',
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () => _showUpdate(context),
                child: const Text('Review update'),
              ),
              TextButton(
                onPressed: () => selectTab(1),
                child: const Text('Open Alerts'),
              ),
            ],
          ),
        ),
      );
    }
    if (index == 0 && !events) return _OrbitHome(this, DateTime.parse(date));
    if (index == 4) {
      return _Timeline(this, agendaDay ?? DateUtils.dateOnly(now()), synced);
    }
    return RefreshIndicator(
      onRefresh: () async {
        await load();
        if (mounted) await health();
      },
      child: ListView(
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        padding: EdgeInsets.zero,
        physics: const ClampingScrollPhysics(
          parent: AlwaysScrollableScrollPhysics(),
        ),
        children: [
          for (final (i, child) in content(index).indexed)
            if (i == 0)
              child
            else
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: child,
              ),
          const SafeArea(top: false, child: SizedBox(height: 24)),
        ],
      ),
    );
  }

  void _stopMorph() {
    if (_morphFrom == null) return;
    _morphFrom = null;
    _pageMorph.value = 1;
  }

  // Only an explicit navigation request can move the controller.
  void preparePage(int n) {
    if (!ready || pages.positions.length != 1) return;
    final from = pagePosition, to = _dockOrder.indexOf(n);
    if (to < 0 || (from == to && !pages.position.isScrollingNotifier.value)) {
      return;
    }
    _stopMorph();
    if (MediaQuery.disableAnimationsOf(context)) {
      pages.jumpToPage(to);
    } else if ((to - from).abs() > 1) {
      _morphFrom = from;
      pages.jumpToPage(to);
      _pageMorph.forward(from: 0);
    } else {
      pages.animateToPage(
        to,
        duration: const Duration(milliseconds: 320),
        curve: Curves.easeOutCubic,
      );
    }
  }

  void selectTab(int n) {
    preparePage(n);
    _commitTab(n);
  }

  void _commitTab(int n) {
    if (tab == n) return;
    FocusScope.of(context).unfocus();
    setState(() {
      if (n == 3) teamDuty = true;
      tab = n;
      searchingTasks = false;
      query = '';
    });
    _rememberTab();
    if (n == 1) {
      recovered = null;
      health();
      load(onlyAlerts: true);
    }
  }

  bool get homeSky =>
      !events &&
      (ready || loading) &&
      homeLayout == _HomeLayout.focus &&
      !MediaQuery.highContrastOf(context);

  double get pagePosition {
    final p = pages.positions.length == 1 ? pages.page : null;
    return (p ?? _dockOrder.indexOf(tab).toDouble()).clamp(
      0.0,
      _dockOrder.length - 1.0,
    );
  }

  double artProgress(double p, int index) =>
      MediaQuery.disableAnimationsOf(context)
      ? 1.0
      : (1 - (p - _dockOrder.indexOf(index)).abs()).clamp(0.0, 1.0);

  // Track fractional pages without rebuilding the lists or committing a tab mid-drag.
  Widget followPage(Widget Function(double) builder) {
    if (!ready) return builder(_dockOrder.indexOf(tab).toDouble());
    return ListenableBuilder(
      listenable: _pageTicker,
      builder: (_, _) => builder(pagePosition),
    );
  }

  _WorkspaceSky skyAt(double p) {
    final target = _skyAt(p);
    final from = _morphFrom;
    if (from == null || _pageMorph.value >= 1) return target;
    final start = _skyAt(from);
    final t = Curves.easeOutCubic.transform(_pageMorph.value);
    Color mix(Color a, Color b) => Color.lerp(a, b, t)!;
    return _WorkspaceSky(
      top: mix(start.top, target.top),
      horizon: mix(start.horizon, target.horizon),
      base: mix(start.base, target.base),
      ink: mix(start.ink, target.ink),
      twilight: start.twilight + (target.twilight - start.twilight) * t,
      extent: start.extent + (target.extent - start.extent) * t,
    );
  }

  _WorkspaceSky _skyAt(double p) {
    final base = Theme.of(context).scaffoldBackgroundColor;
    final dark = colors.brightness == Brightness.dark;
    final plain = (base, base, Colors.transparent);
    (Color, Color, Color) palette(int index) {
      if (MediaQuery.highContrastOf(context)) return plain;
      if (_dockOrder[index] == 1) {
        final sky = _WorkspaceSky.alerts(context);
        return (sky.top, sky.horizon, sky.ink);
      }
      return switch (_dockOrder[index]) {
        0 when !homeSky => plain,
        0 =>
          dark
              ? (
                  const Color(0xff0d2040),
                  const Color(0xff091325),
                  const Color(0xff93caff),
                )
              : (_morning, const Color(0xfff3f9ff), const Color(0xff6293ed)),
        2 =>
          dark
              ? (const Color(0xff211c3d), const Color(0xff211629), _lilac)
              : (
                  const Color(0xffe7e0ff),
                  const Color(0xffffedf2),
                  const Color(0xff8264cc),
                ),
        4 =>
          dark
              ? (const Color(0xff0b2a31), const Color(0xff04161c), _mint)
              : (
                  const Color(0xffd6f4ef),
                  const Color(0xffeefaf9),
                  const Color(0xff329e95),
                ),
        3 =>
          dark
              ? (const Color(0xff301f25), const Color(0xff190f1c), _butter)
              : (
                  const Color(0xffffe5d3),
                  const Color(0xfffff3eb),
                  const Color(0xffc67954),
                ),
        _ => plain,
      };
    }

    final from = palette(p.floor()), to = palette(p.ceil());
    Color blend(Color a, Color b) => Color.lerp(a, b, p % 1)!;
    return _WorkspaceSky(
      top: blend(from.$1, to.$1),
      horizon: blend(from.$2, to.$2),
      base: base,
      ink: blend(from.$3, to.$3),
      twilight: (1 - (p - _dockOrder.indexOf(2)).abs()).clamp(0.0, 1.0),
    );
  }

  Widget workspaceHeader(double p) {
    final dark = colors.brightness == Brightness.dark;
    final home = kDebugMode && !events && ready ? (1 - p).clamp(0.0, 1.0) : 0.0;
    final night = dark ? (p - (_dockOrder.length - 2)).clamp(0.0, 1.0) : 0.0;
    final foreground = Color.lerp(colors.onSurface, Colors.white, night)!;
    final connected = pagerStatus(device) == 'Connected';
    return AppBar(
      backgroundColor: skyAt(p).top,
      foregroundColor: foreground,
      animateColor: false,
      titleSpacing: 16,
      titleTextStyle: _display(18, color: foreground),
      title: Stack(
        alignment: Alignment.centerLeft,
        children: [
          if (home > 0)
            IgnorePointer(
              ignoring: home < .5,
              child: Opacity(
                opacity: (2 * home - 1).clamp(0.0, 1.0),
                child: PopupMenuButton<_HomeLayout>(
                  tooltip: 'Compare Home layouts',
                  initialValue: homeLayout,
                  onSelected: (value) => setState(() => homeLayout = value),
                  itemBuilder: (_) => [
                    for (final layout in _HomeLayout.values)
                      PopupMenuItem(value: layout, child: Text(layout.label)),
                  ],
                  child: SizedBox(
                    height: 48,
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Flexible(
                          child: FittedBox(
                            fit: BoxFit.scaleDown,
                            child: Text(homeLayout.label, style: _homeText(16)),
                          ),
                        ),
                        const Icon(Icons.expand_more, size: 20),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          if (home < 1)
            IgnorePointer(
              ignoring: home >= .5,
              child: Opacity(
                opacity: (1 - 2 * home).clamp(0.0, 1.0),
                child: Semantics(
                  button: ready,
                  hint: ready ? 'About Orbitail' : null,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(12),
                    onTap: ready
                        ? () => _aboutOrbitail(context, settings, workspaceLogo)
                        : null,
                    child: _WorkspaceIdentity(
                      settings,
                      workspaceLogo,
                      compact: true,
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
      actions: [
        IconButton(
          tooltip: pagerStatus(device),
          color: connected
              ? Color.lerp(_recoveryColor(colors), _mint, night)
              : Color.lerp(colors.primary, _sun, night),
          onPressed: device['notifications'] == false
              ? () => native.invokeMethod('settings', 'notifications')
              : pager,
          icon: PhosphorIcon(
            connected
                ? PhosphorIconsDuotone.broadcast
                : PhosphorIconsDuotone.bellSlash,
            size: 20,
          ),
        ),
        IconButton(
          tooltip: 'Search workspace',
          onPressed: ready && !needsUpdate
              ? () => discover('Search workspace')
              : null,
          icon: const PhosphorIcon(PhosphorIconsBold.magnifyingGlass, size: 21),
        ),
        IconButton(
          tooltip: 'Inbox',
          onPressed: ready && !needsUpdate ? () => discover('Inbox') : null,
          icon: Badge.count(
            count: unread,
            isLabelVisible: unread > 0,
            child: const PhosphorIcon(PhosphorIconsDuotone.bell),
          ),
        ),
        IconButton(
          tooltip: 'Settings',
          icon: Container(
            width: 34,
            height: 34,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: Color.lerp(_ink, _sun, night),
            ),
            child: Text(
              (me['name'] as String? ?? '')
                  .split(' ')
                  .where((s) => s.isNotEmpty)
                  .take(2)
                  .map((s) => s.characters.first)
                  .join()
                  .toUpperCase(),
              style: TextStyle(
                color: night > .55 ? _ink : _butter,
                fontSize: 13,
                fontWeight: FontWeight.w700,
              ),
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
    );
  }

  @override
  Widget build(BuildContext context) {
    if (loading && !ready) {
      // The authenticated shell already draws the launch above this page.
      return widget.onLoaded == null
          ? const _WorkspaceLaunch()
          : const SizedBox.shrink();
    }
    return _PageDepth(
      enabled: tab != 1 || colors.brightness != Brightness.dark,
      child: Scaffold(
        extendBody: true,
        appBar: PreferredSize(
          preferredSize: Size.fromHeight(
            Theme.of(context).appBarTheme.toolbarHeight ?? kToolbarHeight,
          ),
          child: followPage(workspaceHeader),
        ),
        body: SafeArea(
          bottom: false,
          child: Column(
            children: [
              if (offline && error == null)
                Material(
                  color: colors.surface,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 6,
                    ),
                    child: Row(
                      children: [
                        PhosphorIcon(
                          PhosphorIconsDuotone.cloudSlash,
                          size: 16,
                          color: colors.onSurfaceVariant,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Offline · showing last synced data',
                            style: _homeText(
                              12,
                              color: colors.onSurfaceVariant,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              if (silenced.isNotEmpty)
                Material(
                  color: colors.primaryContainer,
                  child: ListTile(
                    textColor: colors.onPrimaryContainer,
                    iconColor: colors.onPrimaryContainer,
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
              if (ready && (!needsUpdate || tab == 1)) const _UpdateBanner(),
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
                      Positioned(
                        top: 0,
                        left: 0,
                        right: 0,
                        height: 184,
                        child: followPage(
                          (p) => CustomPaint(painter: skyAt(p)),
                        ),
                      ),
                      _PageTurn(this),
                    ],
                  ),
                ),
            ],
          ),
        ),
        bottomNavigationBar: followPage(
          (p) => WorkDock(
            page: p,
            count: count,
            select: selectTab,
            creating: creating,
            create: ready && !loading && !needsUpdate ? chooseAdd : null,
            jumpFrom: _morphFrom,
            jumpProgress: _pageMorph.value,
          ),
        ),
      ),
    );
  }
}
