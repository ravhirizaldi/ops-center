part of 'main.dart';

bool onDay(RowData row, DateTime day) {
  final start = tz.TZDateTime(tz.local, day.year, day.month, day.day);
  final end = tz.TZDateTime(tz.local, day.year, day.month, day.day + 1);
  return local(row['start']).isBefore(end) && local(row['end']).isAfter(start);
}

Set<String> attendees(RowData event) => {
  if (event['type'] != 'Onsite Visit' || event['participants'].isEmpty)
    event['organizer'],
  ...List<String>.from(event['participants']),
};

List<({String time, bool event, RowData row})> dayLog(
  DateTime day,
  List<RowData> activities,
  Iterable<RowData> events,
) {
  final entries = [
    for (final r in activities)
      (time: (r['startTime'] as String?) ?? '', event: false, row: r),
    for (final r in events)
      if (onDay(r, day))
        (
          time:
              r['allDay'] == true ||
                  !DateUtils.isSameDay(local(r['start']), day)
              ? ''
              : clock(r['start']),
          event: true,
          row: r,
        ),
  ];
  entries.sort((a, b) {
    String order(String time, bool event) =>
        time.isEmpty && !event ? '24:00' : time;
    final diff = order(a.time, a.event).compareTo(order(b.time, b.event));
    if (diff != 0 || a.event == b.event) return diff;
    return a.event ? -1 : 1;
  });
  return entries;
}

List<List<RowData>> groupVisits(Iterable<RowData> visits) {
  final groups = <(String, DateTime, DateTime), List<RowData>>{};
  final stops = <List<RowData>>[];
  for (final visit in visits) {
    final place = (visit['location'] as String? ?? '').trim().toLowerCase();
    if (place.isEmpty) {
      stops.add([visit]);
      continue;
    }
    final key = (place, local(visit['start']), local(visit['end']));
    final group = groups[key] ??= [];
    if (group.isEmpty) stops.add(group);
    group.add(visit);
  }
  return stops;
}

Map<String, List<RowData>> dutyByMember(
  DateTime day,
  List<RowData> availability,
  List<RowData> schedule,
) {
  final plans = <String, List<RowData>>{};
  for (final r in [...availability, ...schedule]) {
    if (!onDay(r, day)) continue;
    final people = r['member'] == null ? attendees(r) : <String>{r['member']};
    for (final id in people) {
      (plans[id] ??= []).add(r);
    }
  }
  for (final entries in plans.values) {
    entries.sort((a, b) => a['start'].compareTo(b['start']));
  }
  return plans;
}

bool conflictsWith(RowData event, RowData other) {
  if (event['id'] != null && other['id'] == event['id']) return false;
  if (event['status'] == 'Cancelled' ||
      other['status'] == 'Cancelled' ||
      !local(event['start']).isBefore(local(other['end'])) ||
      !local(other['start']).isBefore(local(event['end']))) {
    return false;
  }
  final team = attendees(event);
  if (other['member'] != null) {
    return team.contains(other['member']) &&
        ['Leave', 'Sick', 'Off Duty', 'Onsite'].contains(other['status']);
  }
  return attendees(other).any(team.contains);
}

class _EventSummary extends StatelessWidget {
  const _EventSummary(this.work, this.event);
  final _WorkspaceState work;
  final RowData event;

  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    final allDay = event['allDay'] == true;
    final start = local(event['start']), end = local(event['end']);
    final last = allDay ? end.subtract(const Duration(milliseconds: 1)) : end;
    final same = DateUtils.isSameDay(start, last);
    final date = DateFormat('EEE, d MMM y');
    final members = Set<String>.from(event['participants']);
    final organizer = event['organizer'];
    final visit = event['type'] == 'Onsite Visit';
    final task = work.projectTasks
        .where((t) => t['id'] == event['task'])
        .firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Material(
          color: const Color(0xff084945),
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
                      event['type'],
                      style: _homeText(14, color: Colors.white),
                    ),
                    StatusTag(event['status'], color: const Color(0xffbef1e7)),
                  ],
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    for (final d in [start, if (!allDay || !same) last]) ...[
                      if (d != start)
                        const Padding(
                          padding: EdgeInsets.symmetric(horizontal: 12),
                          child: Icon(
                            Icons.arrow_forward_rounded,
                            color: Color(0xff9bf3e1),
                            size: 22,
                          ),
                        ),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            if (!allDay)
                              FittedBox(
                                fit: BoxFit.scaleDown,
                                child: Text(
                                  DateFormat.Hm().format(d),
                                  style: times.copyWith(
                                    fontSize: 28,
                                    color: Colors.white,
                                  ),
                                ),
                              ),
                            Text(
                              date.format(d),
                              style: _homeText(
                                allDay ? 18 : 13,
                                color: Colors.white,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
                const Divider(height: 24, color: Colors.white24),
                Row(
                  children: [
                    const PhosphorIcon(
                      PhosphorIconsDuotone.clock,
                      color: Color(0xffbef1e7),
                      size: 18,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        '${allDay ? 'All day' : _duration(end.difference(start).inMinutes)} · ${tz.local.name}',
                        style: _homeText(14, color: const Color(0xffbef1e7)),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        for (final (icon, text) in [
          if ((event['location'] ?? '').isNotEmpty)
            (PhosphorIconsDuotone.mapPin, event['location'] as String),
          if (event['project'] != null)
            (PhosphorIconsDuotone.folderOpen, work.project(event['project'])),
          if (task != null)
            (PhosphorIconsDuotone.listChecks, task['title'] as String),
        ])
          Padding(
            padding: const EdgeInsets.only(top: 16),
            child: work.detailLine(icon, text, color: c.onSurface),
          ),
        if (organizer != null) ...[
          const SizedBox(height: 16),
          Row(
            children: [
              work.face(organizer),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  'Organizer · ${work.name(organizer)}',
                  style: _homeText(15),
                ),
              ),
            ],
          ),
        ],
        if (members.isNotEmpty) ...[
          const SizedBox(height: 12),
          Row(
            children: [
              if (members.length == 1)
                work.face(members.first)
              else
                _Crew(work, members),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${visit ? 'Engineers' : 'Participants'} · ${members.length}',
                      style: _homeText(15),
                    ),
                    Text(
                      members.map(work.name).join(', '),
                      style: TextStyle(color: c.onSurfaceVariant),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ],
      ],
    );
  }
}

class EventForm extends StatefulWidget {
  const EventForm({
    super.key,
    required this.face,
    required this.day,
    required this.me,
    required this.users,
    required this.projects,
    required this.tasks,
    required this.commitments,
    this.initialTime,
    this.event,
  });
  final DateTime day;
  final Widget Function(String) face;
  final DateTime? initialTime;
  final RowData me;
  final RowData? event;
  final List<RowData> users, projects, tasks;
  final Iterable<RowData> commitments;
  @override
  State<EventForm> createState() => _EventFormState();
}

class _EventFormState extends State<EventForm> with WidgetsBindingObserver {
  late final row = widget.event;
  String get _draftKey =>
      draftKey('event', widget.me['id'], row?['id'] ?? 'new');
  late final title = TextEditingController(text: row?['title']);
  late final description = TextEditingController(text: row?['description']);
  late final location = TextEditingController(text: row?['location']);
  late final links = TextEditingController(
    text: row?['meetingLinks']?.join('\n'),
  );
  late final notes = TextEditingController(text: row?['minutes']);
  late String type = row?['type'] ?? 'Meeting',
      status = row?['status'] ?? 'Scheduled';
  late String organizer = row?['organizer'] ?? widget.me['id'];
  late String? project = row?['project'], task = row?['task'];
  late Set<String> participants = Set<String>.from(row?['participants'] ?? []);
  late bool allDay = row?['allDay'] ?? false;
  late DateTime start, end;
  late String initial;
  bool busy = false;
  bool get visit => type == 'Onsite Visit';
  bool get admin => widget.me['role'] == 'Administrator';
  late final people = <String, String>{
    for (final u in widget.users)
      if (u['active'] == true ||
          participants.contains(u['id']) ||
          u['id'] == organizer)
        u['id']: u['name'],
  };

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    final day = widget.day, at = widget.initialTime ?? now();
    start = row == null
        ? tz.TZDateTime(
            tz.local,
            day.year,
            day.month,
            day.day,
            at.hour,
            at.minute,
          )
        : local(row!['start']);
    end = row == null
        ? start.add(const Duration(hours: 1))
        : local(row!['end']);
    // Show the last included calendar day; the API stores the next exclusive midnight.
    if (allDay) end = end.subtract(const Duration(days: 1));
    initial = jsonEncode(fields);
    _restoreDraft();
  }

  Future<void> _restoreDraft() async {
    final raw = await readDraft(_draftKey);
    if (!mounted || raw == null) return;
    try {
      if (raw == initial) return;
      final data = jsonDecode(raw) as RowData;
      title.text = data['title'] ?? title.text;
      description.text = data['description'] ?? description.text;
      location.text = data['location'] ?? location.text;
      notes.text = data['minutes'] ?? notes.text;
      links.text = List<String>.from(data['meetingLinks'] ?? const [])
          .join('\n');
      type = data['type'] ?? type;
      status = data['status'] ?? status;
      organizer = data['organizer'] ?? organizer;
      if (data.containsKey('project')) project = data['project'];
      if (data.containsKey('task')) task = data['task'];
      if (data['participants'] is List) {
        participants = Set<String>.from(data['participants']);
      }
      allDay = data['allDay'] == true;
      if (data['start'] != null) start = local(data['start']);
      if (data['end'] != null) {
        final restoredEnd = local(data['end']);
        end = allDay
            ? restoredEnd.subtract(const Duration(days: 1))
            : restoredEnd;
      }
      if (mounted) setState(() {});
    } catch (_) {
      // Ignore an unreadable local draft and keep the editor content.
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if ((state == AppLifecycleState.paused ||
            state == AppLifecycleState.inactive) &&
        !busy &&
        jsonEncode(fields) != initial) {
      writeDraft(_draftKey, jsonEncode(fields));
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    for (final c in [title, description, location, links, notes]) {
      c.dispose();
    }
    super.dispose();
  }

  DateTime get from => allDay
      ? tz.TZDateTime(tz.local, start.year, start.month, start.day)
      : start;
  DateTime get until =>
      allDay ? tz.TZDateTime(tz.local, end.year, end.month, end.day + 1) : end;
  RowData get fields => {
    if (row != null) 'version': row!['version'],
    'title': title.text.trim(),
    'type': type,
    'status': status,
    'organizer': organizer,
    'participants': participants.toList(),
    'project': project,
    'task': task,
    'description': description.text,
    'minutes': notes.text,
    'location': location.text.trim(),
    'meetingLinks': _links(links.text),
    'allDay': allDay,
    'start': from.toUtc().toIso8601String(),
    'end': until.toUtc().toIso8601String(),
  };

  Future<void> save() async {
    if (busy) return;
    FocusScope.of(context).unfocus();
    if (title.text.trim().isEmpty) {
      return notify(context, 'Enter an event title.');
    }
    if (!until.isAfter(from)) {
      return notify(context, 'Choose an end after the start.');
    }
    if (visit && project == null) {
      return notify(context, 'Choose a client project for this visit.');
    }
    if (visit && location.text.trim().isEmpty) {
      return notify(context, 'Enter a visit destination.');
    }
    if (visit && participants.isEmpty) {
      return notify(context, 'Choose the engineers attending this visit.');
    }
    final overlaps = widget.commitments
        .where((e) => conflictsWith(fields, e))
        .toList();
    if (overlaps.isNotEmpty) {
      final proceed = await workSheet<bool>(
        context,
        'Schedule conflicts',
        (c) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (final r in overlaps)
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(
                  r['title'] ?? '${people[r['member']]} · ${r['status']}',
                ),
                subtitle: Text('${stamp(r['start'])} – ${stamp(r['end'])}'),
              ),
            FilledButton(
              onPressed: () => Navigator.pop(c, true),
              child: const Text('Save anyway'),
            ),
            TextButton(
              onPressed: () => Navigator.pop(c),
              child: const Text('Adjust event'),
            ),
          ],
        ),
      );
      if (!mounted || proceed != true) return;
    }
    setState(() => busy = true);
    try {
      final saved = await api(
        row == null ? 'schedules' : 'schedules/${row!['id']}',
        method: row == null ? 'POST' : 'PUT',
        body: fields,
      );
      clearDraft(_draftKey);
      if (mounted) Navigator.pop(context, saved as RowData);
    } catch (e) {
      if (mounted) notify(context, message(e), kind: Notice.error);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> pick(bool first, bool time) async {
    FocusScope.of(context).unfocus();
    final old = first ? start : end;
    final result = await pickMoment(
      context,
      '${first ? 'Start' : 'End'} ${time ? 'time' : 'date'}',
      old,
      time: time,
      start: first ? null : start,
    );
    if (!mounted || result == null) return;
    final d = time ? old : result, t = time ? result : old;
    final value = tz.TZDateTime(
      tz.local,
      d.year,
      d.month,
      d.day,
      t.hour,
      t.minute,
    );
    setState(() {
      if (first) {
        final duration = end.difference(start);
        start = value;
        end = start.add(
          duration.isNegative ? const Duration(hours: 1) : duration,
        );
      } else {
        end = value;
      }
    });
  }

  Widget moment(bool first) {
    final d = first ? start : end;
    final style = TextButton.styleFrom(
      foregroundColor: Colors.white,
      minimumSize: const Size(48, 64),
      padding: const EdgeInsets.symmetric(horizontal: 8),
      alignment: Alignment.centerLeft,
    );
    return Row(
      children: [
        SizedBox(
          width: 16,
          height: 68,
          child: Stack(
            alignment: Alignment.center,
            children: [
              Positioned(
                top: first ? 34 : 0,
                bottom: first ? 0 : 34,
                child: Container(width: 1, color: Colors.white54),
              ),
              Icon(
                first ? Icons.radio_button_checked : Icons.circle,
                size: 14,
                color: const Color(0xff9bf3e1),
              ),
            ],
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          flex: 5,
          child: TextButton(
            style: style,
            onPressed: () => pick(first, false),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    const Icon(
                      Icons.calendar_today_outlined,
                      size: 14,
                      color: Color(0xffbef1e7),
                    ),
                    const SizedBox(width: 6),
                    Flexible(
                      child: Text(
                        first ? 'Start' : 'End',
                        style: _homeText(13, color: const Color(0xffbef1e7)),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    DateFormat('EEE, d MMM y').format(d),
                    style: _homeText(16),
                  ),
                ),
              ],
            ),
          ),
        ),
        Expanded(
          flex: 3,
          child: TextButton(
            style: style.copyWith(alignment: const AlignmentDirectional(1, 0)),
            onPressed: () => pick(first, true),
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                DateFormat.Hm().format(d),
                semanticsLabel:
                    '${first ? 'Start' : 'End'} time ${DateFormat.Hm().format(d)}',
                style: times.copyWith(
                  fontSize: 27,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget calendarDay(bool first) {
    final date = first ? start : end;
    return Expanded(
      child: TextButton(
        onPressed: () => pick(first, false),
        style: TextButton.styleFrom(
          foregroundColor: Colors.white,
          padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 4),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
          ),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              first ? 'Start' : 'End',
              style: _homeText(13, color: const Color(0xffbef1e7)),
            ),
            const SizedBox(height: 4),
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                DateFormat('d MMM').format(date),
                style: _homeText(24),
              ),
            ),
            const SizedBox(height: 4),
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                DateFormat('EEE, y').format(date),
                style: _homeText(14),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget dayRange() {
    final days = DateTime.utc(
      end.year,
      end.month,
      end.day + 1,
    ).difference(DateTime.utc(start.year, start.month, start.day)).inDays;
    return Row(
      children: [
        calendarDay(true),
        Flexible(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              AnimatedRotation(
                duration: motion(context) * 2,
                curve: Curves.easeOutBack,
                turns: allDay ? 0 : -.18,
                child: _art('date-planet', width: 44, height: 40),
              ),
              const SizedBox(height: 4),
              Text(
                days < 1
                    ? 'Check dates'
                    : days == 1
                    ? '1 day'
                    : '$days days',
                textAlign: TextAlign.center,
                style: _homeText(13, color: const Color(0xffffe69b)),
              ),
            ],
          ),
        ),
        calendarDay(false),
      ],
    );
  }

  @override
  Widget build(BuildContext context) => _Editor(
    title: row == null ? 'New event' : 'Edit event',
    onDiscard: () => clearDraft(_draftKey),
    footer: _EditorSave(
      row == null ? 'Create event' : 'Save changes',
      const Color(0xff00665e),
      busy ? null : save,
      icon: const PhosphorIcon(PhosphorIconsDuotone.calendarCheck),
    ),
    busy: busy,
    dirty: () => jsonEncode(fields) != initial,
    children: [
      _WorkField(
        label: 'Event title',
        headline: true,
        hint: 'Event title',
        controller: title,
      ),
      PickField(
        title: 'Event type',
        icon: PhosphorIconsDuotone.calendarDots,
        value: type,
        choices: _choices(const [
          'Meeting',
          'Onsite Visit',
          'Deployment',
          'Maintenance',
          'Client Appointment',
          'Internal Activity',
          'Training',
          'Other',
        ]),
        onPick: (v) => setState(() {
          type = v!;
          if (visit && participants.isEmpty) participants.add(organizer);
          if (visit &&
              !widget.projects.any(
                (p) => p['id'] == project && (p['client'] ?? '').isNotEmpty,
              )) {
            project = null;
            task = null;
          }
        }),
      ),
      const SizedBox(height: 8),
      Material(
        animationDuration: motion(context),
        color: allDay ? const Color(0xff00665e) : const Color(0xff084945),
        borderRadius: BorderRadius.circular(24),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            children: [
              AnimatedCrossFade(
                duration: motion(context),
                firstCurve: Curves.easeOut,
                secondCurve: Curves.easeIn,
                sizeCurve: Curves.easeInOutCubic,
                crossFadeState: allDay
                    ? CrossFadeState.showSecond
                    : CrossFadeState.showFirst,
                firstChild: Column(children: [moment(true), moment(false)]),
                secondChild: dayRange(),
              ),
              const Divider(height: 16, color: Colors.white30),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      tz.local.name,
                      style: _homeText(14, color: Colors.white),
                    ),
                  ),
                  Semantics(
                    toggled: allDay,
                    child: TextButton.icon(
                      style: TextButton.styleFrom(
                        backgroundColor: allDay
                            ? const Color(0xffbef1e7)
                            : Colors.white10,
                        foregroundColor: allDay
                            ? const Color(0xff084945)
                            : Colors.white,
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                        animationDuration: motion(context),
                      ),
                      onPressed: () {
                        HapticFeedback.selectionClick();
                        setState(() {
                          allDay = !allDay;
                          if (!allDay && !end.isAfter(start)) {
                            end = start.add(const Duration(hours: 1));
                          }
                        });
                      },
                      icon: PhosphorIcon(
                        allDay
                            ? PhosphorIconsBold.check
                            : PhosphorIconsBold.sun,
                        size: 18,
                      ),
                      label: const Text('All day'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
      const SizedBox(height: 24),
      Text(visit ? 'Onsite team' : 'People & place', style: _homeText(20)),
      const SizedBox(height: 8),
      if (admin)
        PickField(
          title: 'Organizer',
          icon: PhosphorIconsDuotone.userCircle,
          value: organizer,
          choices: people,
          face: widget.face,
          onPick: (v) => setState(() => organizer = v!),
        )
      else
        Row(
          children: [
            widget.face(organizer),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                'Organizer · ${widget.me['name']}',
                style: _homeText(15),
              ),
            ),
          ],
        ),
      _PeopleField(
        title: visit ? 'Engineers' : 'Participants',
        people: people,
        face: widget.face,
        value: participants,
        onChanged: (v) => setState(() => participants = v),
      ),
      const SizedBox(height: 8),
      _WorkField(
        label: visit ? 'Destination' : 'Location',
        hint: 'e.g. Jakarta office, floor 3',
        controller: location,
      ),
      const SizedBox(height: 16),
      _WorkField(
        label: 'Meeting links',
        hint: 'One meeting URL per line',
        controller: links,
        lines: 2,
        urls: true,
      ),
      const Divider(height: 32),
      PickField(
        title: 'Status',
        icon: PhosphorIconsDuotone.radioButton,
        value: status,
        choices: _choices([
          'Scheduled',
          'Confirmed',
          if (status == 'In Progress') 'In Progress',
          'Completed',
          if (row != null && (admin || row?['organizer'] == widget.me['id']))
            'Cancelled',
        ]),
        onPick: (v) => setState(() => status = v!),
      ),
      _ProjectFields(
        projects: widget.projects,
        tasks: widget.tasks,
        project: project,
        task: task,
        visit: visit,
        onProject: (v) => setState(() {
          project = v;
          task = null;
        }),
        onTask: (v) => setState(() => task = v),
      ),
      const SizedBox(height: 16),
      _WorkField(
        label: 'Description',
        hint: 'Agenda, preparation or access details',
        controller: description,
        lines: 3,
      ),
      if (row != null || status == 'Completed' || notes.text.isNotEmpty) ...[
        const SizedBox(height: 16),
        _WorkField(
          label: 'Meeting notes',
          hint: 'Decisions and next steps',
          controller: notes,
          lines: 3,
        ),
      ],
    ],
  );
}
