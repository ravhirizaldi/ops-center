part of 'main.dart';

extension _Discovery on _WorkspaceState {
  Future<void> filterAlerts() async {
    final draft = {...alertFilters};
    final apply = await workSheet<bool>(
      context,
      'Search & filter',
      PhosphorIconsDuotone.funnel,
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
              FilledButton(
                onPressed: () => Navigator.pop(c, true),
                child: const Text('Apply filters'),
              ),
              TextButton(
                onPressed: () {
                  draft.clear();
                  Navigator.pop(c, true);
                },
                child: const Text('Clear filters'),
              ),
            ],
          );
        },
      ),
    );
    if (!mounted || apply != true) return;
    alertFilters = draft;
    page = 1;
    alerts = [];
    await load(onlyAlerts: true);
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
      if (kind == 'history') return await discover('Activity history');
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
      await workSheet<void>(
        context,
        r['name'] ?? r['title'] ?? r['category'] ?? r['status'],
        PhosphorIconsDuotone.info,
        (c) => kind == 'standby'
            ? shiftTile(r)
            : Column(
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
                  if (r['end'] != null)
                    Text(
                      kind == 'availability'
                          ? '${stamp(r['start'])} – ${stamp(r['end'])}'
                          : 'Due ${r['end']}',
                    ),
                  if (kind == 'projects')
                    SheetOption(
                      'Discussion',
                      PhosphorIconsDuotone.chatCircle,
                      () {
                        Navigator.pop(c);
                        discussion(kind, r, false);
                      },
                    ),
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
      PhosphorIconsDuotone.notebook,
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
  int? cursor;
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
  @override
  void initState() {
    super.initState();
    if (!search) load();
  }

  @override
  void dispose() {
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
    final result = localMatches();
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
    final matches = browsing || busy || error != null ? localMatches() : items;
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
                (
                  'history',
                  'History',
                  PhosphorIconsDuotone.clockCounterClockwise,
                  _mint,
                ),
              ])
                Expanded(
                  child: InkWell(
                    onTap: () => open({
                      'kind': action == 'history' ? 'history' : 'shortcut',
                      'id': action,
                    }),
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
                              fontSize: 12,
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
                style: _display(18),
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
    final (icon, tint) = switch (item['kind']) {
      'tasks' => (PhosphorIconsDuotone.listChecks, _lilac),
      'schedules' => (PhosphorIconsDuotone.calendarDots, _sky),
      'users' => (PhosphorIconsDuotone.userCircle, _mint),
      'projects' => (PhosphorIconsDuotone.folderOpen, _butter),
      'alerts' => (PhosphorIconsDuotone.siren, _rose),
      _ => (PhosphorIconsDuotone.notebook, _butter),
    };
    final detail = item['detail'] as String?;
    return ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
      leading: Badge(
        isLabelVisible: unread,
        child: CircleAvatar(
          backgroundColor: tint,
          foregroundColor: _ink,
          child: item['kind'] == 'users' && search
              ? Text(
                  (item['label'] as String).characters.first.toUpperCase(),
                  style: _display(18),
                )
              : PhosphorIcon(icon, size: 21),
        ),
      ),
      title: Text(
        item['label'],
        style: TextStyle(
          fontSize: 14,
          fontWeight: unread ? FontWeight.w700 : FontWeight.w500,
        ),
      ),
      subtitle: detail == null || detail.isEmpty
          ? null
          : Text(detail, maxLines: 2, overflow: TextOverflow.ellipsis),
      trailing: const PhosphorIcon(PhosphorIconsBold.arrowUpRight, size: 16),
      onTap: () => open(item),
    );
  }

  Future<void> load({bool next = false}) async {
    final token = ++generation;
    final n = next ? page + 1 : 1;
    setState(() {
      busy = true;
      error = null;
      if (!next) {
        items = [];
        more = false;
      }
    });
    try {
      if (search) {
        final found = query.isEmpty ? <RowData>[] : await find();
        if (token == generation) items = found;
      } else {
        final data = await api(
          inbox
              ? 'notifications?filter=$filter&page=$n&limit=30'
              : 'daily?member=${widget.work.me['id']}&limit=30${next ? '&before=$cursor' : ''}',
        );
        if (token != generation || !mounted) return;
        page = n;
        cursor = data['before'];
        more = inbox ? data['more'] : cursor != null;
        if (inbox) widget.work.updateUnread(data['unread']);
        for (final r in data['items']) {
          items.add(
            inbox
                ? {
                    'kind': r['kind'],
                    'id': r['activity'] ?? r['entity'],
                    'label': r['text'],
                    'seen': r['seen'],
                    'notice': r['id'],
                    'detail': stamp(r['createdAt']),
                    'review': r['review'],
                    'comment': r['comment'],
                  }
                : {
                    'kind': 'daily',
                    'row': r,
                    'id': r['id'],
                    'label': r['title'],
                    'detail': r['date'],
                  },
          );
        }
      }
    } catch (e) {
      if (token == generation) error = message(e);
    } finally {
      if (mounted && token == generation) setState(() => busy = false);
    }
  }

  Future<void> open([RowData? item]) async {
    if (busy && !search) return;
    if (inbox && (item == null || item['seen'] == 0)) {
      setState(() => busy = true);
      try {
        await api(
          'notifications/${item?['notice'] ?? 'all'}',
          method: 'PUT',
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
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      flexibleSpace: _LightField(
        search
            ? _lilac
            : inbox
            ? _mint
            : _butter,
      ),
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
          TextButton(
            onPressed: busy ? null : () => open(),
            child: const Text('Read all'),
          ),
      ],
    ),
    body: SafeArea(
      child: Column(
        children: [
          if (search)
            _LightField(
              _lilac,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                child: _Glass(
                  radius: BorderRadius.circular(16),
                  child: TextField(
                    controller: input,
                    textInputAction: TextInputAction.search,
                    maxLength: 150,
                    decoration: InputDecoration(
                      hintText: 'Tasks, people, incidents…',
                      filled: false,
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
              ),
            ),
          if (inbox)
            Wrap(
              spacing: 8,
              children: [
                for (final f in ['All', 'Unread', 'Mentions'])
                  ChoiceChip(
                    label: Text(f),
                    selected: filter == f,
                    onSelected: busy
                        ? null
                        : (_) {
                            filter = f;
                            load();
                          },
                  ),
              ],
            ),
          if (busy) const LinearProgressIndicator(),
          if (error != null)
            ListTile(
              title: Text(error!),
              trailing: TextButton(onPressed: load, child: const Text('Retry')),
            ),
          if (search)
            Expanded(child: browse(context))
          else
            Expanded(
              child: RefreshIndicator(
                onRefresh: load,
                child: ListView.builder(
                  padding: const EdgeInsets.all(16),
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
                            _art(
                              inbox ? 'night-watch' : 'field-notes',
                              width: 195,
                            ),
                            const SizedBox(height: 16),
                            Text(
                              inbox
                                  ? 'No notifications here'
                                  : 'No activity history',
                              textAlign: TextAlign.center,
                              style: _display(24),
                            ),
                          ],
                        ),
                      );
                    }
                    return resultTile(items[i]);
                  },
                ),
              ),
            ),
        ],
      ),
    ),
  );
}
