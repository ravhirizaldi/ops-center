part of 'main.dart';

extension _Discovery on _WorkspaceState {
  Future<void> filterAlerts() async {
    final draft = {...alertFilters};
    final apply = await workSheet<bool>(
      context,
      'Search & filter',
      (c) => StatefulBuilder(
        builder: (context, update) {
          Widget field(String key, String title, Map<String, String> values) =>
              PickField(
                title: title,
                icon: PhosphorIconsDuotone.funnel,
                value: draft[key],
                choices: {null: 'Any', ...values},
                onPick: (v) => update(() {
                  if (v == null) {
                    draft.remove(key);
                  } else {
                    draft[key] = v;
                  }
                }),
              );
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextFormField(
                initialValue: draft['q'],
                maxLength: 150,
                decoration: const InputDecoration(
                  labelText: 'Source, incident ID or message',
                ),
                onChanged: (v) {
                  if (v.trim().isEmpty) {
                    draft.remove('q');
                  } else {
                    draft['q'] = v.trim();
                  }
                },
              ),
              field('severity', 'Severity', _choices(['P1', 'P2', 'P3', 'P4'])),
              field('ack', 'Response', {
                'waiting': 'Unclaimed',
                'owned': 'Acknowledged',
              }),
              field('project', 'Project', {
                for (final r in projects) r['id']: r['name'],
              }),
              field('responder', 'Responder', {
                for (final r in users) r['id']: r['name'],
              }),
            ],
          );
        },
      ),
      icon: PhosphorIconsDuotone.funnel,
      footer: (c) => Row(
        children: [
          TextButton(
            onPressed: () {
              draft.clear();
              Navigator.pop(c, true);
            },
            child: const Text('Clear filters'),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: FilledButton(
              onPressed: () => Navigator.pop(c, true),
              child: const Text('Apply filters'),
            ),
          ),
        ],
      ),
    );
    if (!mounted || apply != true) return;
    await showAlerts(draft);
  }

  Future<void> discover(String title) async {
    final item = await Navigator.push(
      context,
      workPage<RowData>(_DiscoveryPage(this, title)),
    );
    if (!mounted || item == null) return;
    final kind = item['kind'], id = item['id'];
    try {
      if (kind == 'shortcut') {
        quickAction(id);
        return;
      }
      if (kind == 'alerts') return await incident(id);
      if (kind == 'daily' && DateTime.tryParse(id) != null && id.length == 10) {
        if (item['review'] != null) {
          return await discoverReport(id, item['review']);
        }
        events = false;
        selectTab(0);
        return await selectDay(DateTime.parse(id));
      }
      if (kind == 'daily') {
        final row =
            item['row'] ??
            ((await api('daily?id=$id'))['items'] as List).firstOrNull;
        if (!mounted) return;
        if (row == null) return notify(context, 'Activity unavailable.');
        return await details(row);
      }
      if (![
        'projects',
        'users',
        'tasks',
        'schedules',
        'standby',
        'availability',
        'milestones',
      ].contains(kind)) {
        return notify(
          context,
          '${item['label']} · Open this update in the desktop workspace.',
        );
      }
      final RowData r = await api('$kind/$id');
      if (!mounted) return;
      if (r['archived'] == true) {
        return notify(context, 'This record was archived.');
      }
      if (item['comment'] == true &&
          ['tasks', 'schedules', 'projects'].contains(kind)) {
        discussion(
          kind,
          r,
          kind == 'tasks'
              ? canEditTask(r)
              : kind == 'schedules' && (admin || r['organizer'] == me['id']),
        );
        return;
      }
      if (kind == 'tasks') return await previewTask(r);
      if (kind == 'schedules') return await details(r, event: true);
      if (kind == 'standby') return await shiftSheet(r);
      if (kind == 'availability') return await agendaSheet([r]);
      await workSheet<void>(
        context,
        r['name'] ?? r['title'] ?? r['category'] ?? r['status'],
        (c) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (final key in [
              'username',
              'position',
              'contact',
              'client',
              'status',
              'location',
              'description',
              'notes',
            ])
              if ((r[key] ?? '').isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: SelectableText(r[key]),
                ),
            if (r['member'] != null) Text(name(r['member'])),
            if (r['owner'] != null) Text('Owner · ${name(r['owner'])}'),
            if (r['end'] != null) Text('Due ${r['end']}'),
            if (kind == 'projects')
              SheetOption('Discussion', PhosphorIconsDuotone.chatCircle, () {
                Navigator.pop(c);
                discussion(kind, r, false);
              }),
            if (kind == 'projects' || kind == 'users')
              for (final task in projectTasks.where(
                (t) => kind == 'projects'
                    ? t['project'] == id
                    : t['assignee'] == id,
              ))
                taskTile(task),
          ],
        ),
      );
    } catch (e) {
      if (mounted) notify(context, message(e), kind: Notice.error);
    }
  }

  Future<void> discoverReport(String day, String member) async {
    final data = await api('daily?member=$member&from=$day&to=$day&limit=250');
    if (!mounted) return;
    await workSheet<void>(
      context,
      '${name(member)} · $day',
      (c) => Column(
        children: [
          if (data['items'].isEmpty) const Text('No activities logged.'),
          for (final item in data['items'])
            SheetOption(
              item['title'],
              PhosphorIconsDuotone.notebook,
              () => details(item),
            ),
        ],
      ),
    );
  }
}

class _DiscoveryPage extends StatefulWidget {
  const _DiscoveryPage(this.work, this.title);
  final _WorkspaceState work;
  final String title;
  @override
  State<_DiscoveryPage> createState() => _DiscoveryPageState();
}

class _DiscoveryPageState extends State<_DiscoveryPage> {
  bool get inbox => widget.title == 'Inbox';
  bool get search => widget.title == 'Search workspace';
  String filter = 'All', query = '';
  int page = 0, generation = 0;
  bool busy = false, more = false;
  String? error;
  List<RowData> items = [];
  final input = TextEditingController();
  static const categories = {
    'tasks': 'Tasks',
    'schedules': 'Events',
    'projects': 'Projects',
    'users': 'People',
    'daily': 'Activities',
    'alerts': 'Incidents',
  };
  Timer? delay;
  bool _refreshing = false, _refreshPending = false;

  void _onRefresh() {
    if (!mounted) return;
    if (busy || _refreshing) {
      _refreshPending = true;
      return;
    }
    load(silent: true);
  }

  @override
  void initState() {
    super.initState();
    refreshSignal.addListener(_onRefresh);
    if (inbox || search) inboxSignal.addListener(_onRefresh);
    if (!search) load();
  }

  @override
  void dispose() {
    refreshSignal.removeListener(_onRefresh);
    inboxSignal.removeListener(_onRefresh);
    delay?.cancel();
    input.dispose();
    super.dispose();
  }

  List<RowData> localMatches() {
    final work = widget.work;
    final result = <RowData>[];
    final words = query.toLowerCase().split(RegExp(r'\s+'));
    final at = now();
    final browsing = query.isEmpty;
    for (final (kind, rows) in [
      ('tasks', browsing && filter == 'All' ? work.tasks : work.projectTasks),
      (
        'schedules',
        browsing && filter == 'All' ? work.myEvents : work.schedule,
      ),
      ('projects', work.projects),
      ('users', work.users),
      if (browsing) ('daily', work.activities),
    ]) {
      var shown = 0;
      for (final r in rows) {
        if (r['archived'] == true || r['active'] == false) continue;
        if (browsing && filter == 'All') {
          if (shown >= 3) break;
          if (kind == 'tasks' && r['status'] == 'Done' ||
              kind == 'schedules' && local(r['end']).isBefore(at)) {
            continue;
          }
        }
        final label = r['title'] ?? r['name'];
        final detail = switch (kind) {
          'tasks' =>
            '${work.project(r['project'])} · ${r['status']} · ${DateFormat('d MMM').format(DateTime.parse(r['end']))}',
          'schedules' => '${stamp(r['start'])} · ${work.project(r['project'])}',
          'users' => r['position'] ?? r['username'],
          'daily' => r['date'],
          _ => r['client'] ?? r['status'],
        };
        final text = [
          label,
          detail,
          if (kind == 'tasks') work.name(r['assignee']),
          r['description'],
          r['username'],
          r['code'],
          r['client'],
          r['location'],
          r['position'],
        ].whereType<String>().join(' ').toLowerCase();
        if (browsing || words.every(text.contains)) {
          result.add({
            'kind': kind,
            'id': r['id'],
            'label': label,
            'detail': detail,
            if (kind == 'daily') 'row': r,
          });
          shown++;
        }
      }
    }
    return result;
  }

  Future<List<RowData>> find() async {
    final result = <RowData>[];
    final q = Uri.encodeQueryComponent(query);
    final all = await Future.wait([
      api('search?q=$q'),
      api('alerts?view=active&limit=10&q=$q'),
    ]);
    for (final r in all[1]['items']) {
      result.add({
        'kind': 'alerts',
        'id': r['id'],
        'label': r['source'],
        'detail': '${r['severity']} · ${r['title']}',
      });
    }
    final data = all.first;
    for (final r in data) {
      if (r['kind'] == 'activity') result.add({...r, 'kind': 'daily'});
      if (['comment', 'attachment'].contains(r['kind'])) {
        final match = RegExp(r'^(tasks|schedules|projects)/([0-9a-f-]{36})$')
            .firstMatch(r['project'] ?? '');
        if (match != null) {
          result.add({...r, 'id': match[2], 'kind': match[1], 'comment': true});
        }
      }
    }
    return result;
  }

  void changeQuery(String value) {
    delay?.cancel();
    generation++;
    setState(() {
      query = value.trim();
      items = [];
      busy = query.isNotEmpty;
      error = null;
      if (query.isEmpty) filter = 'All';
    });
    if (busy) delay = Timer(const Duration(milliseconds: 300), load);
  }

  Widget browse(BuildContext context) {
    final work = widget.work;
    final browsing = query.isEmpty;
    final matches = [
      ...localMatches(),
      if (!browsing && !busy && error == null) ...items,
    ];
    final groups = <String, List<RowData>>{};
    for (final r in matches) {
      (groups[r['kind']] ??= []).add(r);
    }
    return ListView(
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
      children: [
        if (browsing) ...[
          Row(
            children: [
              for (final (action, label, icon, tint) in const [
                (
                  'activity',
                  'Log work',
                  PhosphorIconsDuotone.notePencil,
                  _butter,
                ),
                ('task', 'New task', PhosphorIconsDuotone.listChecks, _lilac),
                (
                  'event',
                  'Plan event',
                  PhosphorIconsDuotone.calendarPlus,
                  _sky,
                ),
              ])
                Expanded(
                  child: InkWell(
                    onTap: () => open({'kind': 'shortcut', 'id': action}),
                    child: Column(
                      children: [
                        Container(
                          width: 54,
                          height: 48,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: tint,
                            borderRadius: BorderRadius.circular(16),
                          ),
                          child: PhosphorIcon(icon, color: _ink, size: 25),
                        ),
                        const SizedBox(height: 8),
                        FittedBox(
                          fit: BoxFit.scaleDown,
                          child: Text(
                            label,
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 8),
        ],
        if (groups.isNotEmpty || filter != 'All')
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (final key in ['All', ...categories.keys])
                  if (key == 'All' ||
                      key == filter ||
                      groups.containsKey(key) ||
                      browsing &&
                          [
                            'tasks',
                            'schedules',
                            'projects',
                            'users',
                          ].contains(key))
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        selected: filter == key,
                        label: Text(categories[key] ?? 'All'),
                        onSelected: (_) => setState(() => filter = key),
                      ),
                    ),
              ],
            ),
          ),
        if (!busy &&
            error == null &&
            (filter == 'All' ? groups.isEmpty : !groups.containsKey(filter)))
          Column(
            children: [
              _art('field-notes', width: 170),
              Text(
                browsing ? 'Nothing to show yet' : 'No matches for “$query”',
                textAlign: TextAlign.center,
                style: _display(21),
              ),
              if (filter != 'All')
                TextButton(
                  onPressed: () => setState(() => filter = 'All'),
                  child: const Text('Show all categories'),
                ),
            ],
          ),
        for (final key in categories.keys)
          if ((filter == 'All' || filter == key) &&
              groups.containsKey(key)) ...[
            Row(
              children: [
                Expanded(
                  child: work.heading(
                    browsing && filter == 'All'
                        ? switch (key) {
                            'tasks' => 'My open tasks',
                            'schedules' => 'Coming up',
                            'daily' => 'Logged work',
                            _ => categories[key]!,
                          }
                        : categories[key]!,
                  ),
                ),
                if (browsing && filter == 'All' && key != 'daily')
                  TextButton(
                    onPressed: () => setState(() => filter = key),
                    child: const Text('See all'),
                  ),
              ],
            ),
            for (final item in groups[key]!) resultTile(item),
          ],
      ],
    );
  }

  Widget resultTile(RowData item) {
    final unread = item['seen'] == 0;
    final c = Theme.of(context).colorScheme;
    final dark = c.brightness == Brightness.dark;
    final (icon, accent) = switch (item['kind']) {
      'tasks' => (PhosphorIconsDuotone.listChecks, dark ? _lilac : _violet),
      'schedules' => (
        PhosphorIconsDuotone.calendarDots,
        dark ? _mint : const Color(0xff00665e),
      ),
      'users' => (PhosphorIconsDuotone.userCircle, c.primary),
      'projects' => (
        PhosphorIconsDuotone.folderOpen,
        dark ? _butter : const Color(0xff963709),
      ),
      'alerts' => (PhosphorIconsDuotone.siren, c.error),
      'standby' => (PhosphorIconsDuotone.shieldCheck, c.primary),
      'availability' => (PhosphorIconsDuotone.mapPin, c.primary),
      _ => (PhosphorIconsDuotone.notebook, c.primary),
    };
    final detail = item['detail'] as String?;
    return ListTile(
      contentPadding: EdgeInsets.symmetric(
        horizontal: inbox ? 14 : 4,
        vertical: 6,
      ),
      horizontalTitleGap: 12,
      leading: Badge(
        isLabelVisible: unread,
        backgroundColor: c.primary,
        smallSize: 9,
        child: CircleAvatar(
          backgroundColor: accent.withValues(alpha: dark ? .17 : .1),
          foregroundColor: accent,
          child: item['kind'] == 'users' && search
              ? Text(
                  (item['label'] as String).characters.first.toUpperCase(),
                  style: _homeText(18),
                )
              : PhosphorIcon(icon, size: 21),
        ),
      ),
      title: Text(
        item['label'],
        semanticsLabel: unread ? 'Unread: ${item['label']}' : null,
        style: TextStyle(
          fontSize: inbox ? 16 : 15,
          height: 1.35,
          fontWeight: unread ? FontWeight.w600 : FontWeight.w500,
        ),
      ),
      subtitle: detail == null || detail.isEmpty
          ? null
          : Text(
              detail,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: _homeText(
                13,
                color: unread ? c.primary : c.onSurfaceVariant,
              ),
            ),
      trailing: PhosphorIcon(
        inbox ? PhosphorIconsBold.caretRight : PhosphorIconsBold.arrowUpRight,
        size: 15,
        color: c.onSurfaceVariant,
      ),
      onTap: () => open(item),
    );
  }

  Future<void> load({bool next = false, bool silent = false}) async {
    final token = ++generation;
    final n = next ? page + 1 : 1;
    _refreshPending = false;
    if (silent) {
      _refreshing = true;
    } else {
      setState(() {
        busy = true;
        error = null;
        if (!next) {
          items = [];
          more = false;
        }
      });
    }
    try {
      if (search) {
        final found = query.isEmpty ? <RowData>[] : await find();
        if (token == generation) items = found;
      } else {
        final rows = <RowData>[];
        // Replace the loaded range together so new arrivals don't duplicate page boundaries.
        var last = n;
        final limit = silent ? page.clamp(1, 8) * 30 : 30;
        RowData data;
        do {
          data = await api(
            'notifications?filter=$filter&page=$last&limit=$limit',
          );
          if (token != generation || !mounted) return;
          rows.addAll((data['items'] as List).cast<RowData>());
          last++;
        } while (silent && data['more'] && rows.length < page * 30);
        page = silent ? math.max(1, (rows.length / 30).ceil()) : n;
        more = data['more'];
        widget.work.updateUnread(data['unread']);
        if (!next) items = [];
        for (final r in rows) {
          items.add({
            'kind': r['kind'],
            'id': r['activity'] ?? r['entity'],
            'label': r['text'],
            'seen': r['seen'],
            'notice': r['id'],
            'detail': stamp(r['createdAt']),
            'review': r['review'],
            'comment': r['comment'],
          });
        }
      }
      if (token == generation) error = null;
    } catch (e) {
      if (token == generation && !silent) error = message(e);
    } finally {
      if (silent) _refreshing = false;
      if (mounted && token == generation) setState(() => busy = false);
      if (mounted && _refreshPending && !busy && !_refreshing) _onRefresh();
    }
  }

  Future<void> open([RowData? item]) async {
    if (busy && !search) return;
    if (inbox && (item == null || item['seen'] == 0)) {
      generation++;
      setState(() => busy = true);
      try {
        await api(
          'notifications/${item?['notice'] ?? 'all'}',
          method: 'PUT',
          live: true,
          body: {},
        );
        if (!mounted) return;
        widget.work.updateUnread(
          item == null ? 0 : math.max(0, widget.work.unread - 1),
        );
        if (item == null) return await load();
      } catch (e) {
        if (mounted) {
          setState(() => busy = false);
          notify(context, message(e), kind: Notice.error);
        }
        return;
      }
    }
    if (mounted) Navigator.pop(context, item);
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final sky = _WorkspaceSky.alerts(context);
    return Scaffold(
      appBar: AppBar(
        backgroundColor: inbox ? sky.top : null,
        titleTextStyle: _homeText(24, color: colors.onSurface),
        titleSpacing: 0,
        title: FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            inbox && widget.work.unread > 0
                ? 'Inbox · ${widget.work.unread}'
                : widget.title,
          ),
        ),
        actions: [
          if (inbox)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: TextButton.icon(
                onPressed: busy || widget.work.unread == 0
                    ? null
                    : () => open(),
                icon: const PhosphorIcon(PhosphorIconsDuotone.checks, size: 20),
                label: const Text('Read all'),
              ),
            ),
        ],
      ),
      bottomNavigationBar: inbox
          ? Material(
              color: colors.surface,
              elevation: 8,
              shadowColor: const Color(0x33143161),
              child: SafeArea(
                top: false,
                minimum: const EdgeInsets.symmetric(horizontal: 16),
                child: _Segment.tabs(
                  const ['All', 'Unread', 'Mentions'],
                  filter,
                  busy
                      ? null
                      : (value) {
                          filter = value;
                          load();
                        },
                ),
              ),
            )
          : null,
      body: SafeArea(
        bottom: !inbox,
        child: CustomPaint(
          painter: inbox ? sky : null,
          child: Column(
            children: [
              if (search)
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                  child: TextField(
                    controller: input,
                    textInputAction: TextInputAction.search,
                    maxLength: 150,
                    decoration: InputDecoration(
                      hintText: 'Tasks, people, incidents…',
                      counterText: '',
                      prefixIcon: const PhosphorIcon(
                        PhosphorIconsBold.magnifyingGlass,
                      ),
                      suffixIcon: input.text.isEmpty
                          ? null
                          : IconButton(
                              tooltip: 'Clear search',
                              icon: const PhosphorIcon(PhosphorIconsBold.x),
                              onPressed: () {
                                input.clear();
                                changeQuery('');
                              },
                            ),
                    ),
                    onChanged: changeQuery,
                  ),
                ),
              if (busy) const LinearProgressIndicator(minHeight: 2),
              if (error != null)
                ListTile(
                  title: Text(error!),
                  trailing: TextButton(
                    onPressed: load,
                    child: const Text('Retry'),
                  ),
                ),
              if (search)
                Expanded(
                  child: ListenableBuilder(
                    listenable: widget.work.snapshotTime,
                    builder: (context, _) => browse(context),
                  ),
                )
              else
                Expanded(
                  child: RefreshIndicator(
                    onRefresh: load,
                    child: ListView.builder(
                      key: ValueKey(filter),
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                      physics: const AlwaysScrollableScrollPhysics(),
                      keyboardDismissBehavior:
                          ScrollViewKeyboardDismissBehavior.onDrag,
                      itemCount: items.length + 1,
                      itemBuilder: (c, i) {
                        if (i == items.length) {
                          if (more) {
                            return TextButton(
                              onPressed: busy ? null : () => load(next: true),
                              child: const Text('Load more'),
                            );
                          }
                          if (items.isNotEmpty || busy || error != null) {
                            return const SizedBox.shrink();
                          }
                          return Padding(
                            padding: const EdgeInsets.all(32),
                            child: Column(
                              children: [
                                const SizedBox(
                                  width: 144,
                                  height: 124,
                                  child: _Orbi('orbi-rest'),
                                ),
                                const SizedBox(height: 16),
                                Text(
                                  switch (filter) {
                                    'Unread' => 'All caught up',
                                    'Mentions' => 'No mentions yet',
                                    _ => 'No notifications yet',
                                  },
                                  textAlign: TextAlign.center,
                                  style: _homeText(21),
                                ),
                              ],
                            ),
                          );
                        }
                        return Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: Material(
                            color: colors.surface,
                            borderRadius: BorderRadius.circular(20),
                            clipBehavior: Clip.antiAlias,
                            child: resultTile(items[i]),
                          ),
                        );
                      },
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
