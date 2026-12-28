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

class EventForm extends StatefulWidget {
  const EventForm({
    super.key,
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
  final DateTime? initialTime;
  final RowData me;
  final RowData? event;
  final List<RowData> users, projects, tasks;
  final Iterable<RowData> commitments;
  @override
  State<EventForm> createState() => _EventFormState();
}

class _EventFormState extends State<EventForm> {
  late final row = widget.event;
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
  }

  @override
  void dispose() {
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
        PhosphorIconsDuotone.calendarDots,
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
    final colors = Theme.of(context).colorScheme;
    final style = TextButton.styleFrom(
      foregroundColor: colors.onSurface,
      backgroundColor: colors.surface,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      minimumSize: const Size(48, 50),
      padding: const EdgeInsets.symmetric(horizontal: 8),
    );
    return Row(
      children: [
        Expanded(
          flex: 3,
          child: Text(
            first ? 'Start' : 'End',
            style: const TextStyle(fontWeight: FontWeight.w600),
          ),
        ),
        Expanded(
          flex: 8,
          child: TextButton(
            style: style,
            onPressed: () => pick(first, false),
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                DateFormat('d MMM yyyy').format(d),
                style: times.copyWith(fontSize: 16),
              ),
            ),
          ),
        ),
        if (!allDay) ...[
          const SizedBox(width: 8),
          Expanded(
            flex: 5,
            child: TextButton(
              style: style,
              onPressed: () => pick(first, true),
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  DateFormat.Hm().format(d),
                  style: times.copyWith(
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ),
          ),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) => _Editor(
    tint: _sky,
    title: row == null ? 'New event' : 'Edit event',
    action: row == null ? 'Create event' : 'Save changes',
    busy: busy,
    save: save,
    dirty: () => jsonEncode(fields) != initial,
    children: [
      Panel(
        Column(
          children: [
            _WorkField(
              label: 'Event title',
              hint: 'e.g. Network maintenance',
              controller: title,
            ),
            const SizedBox(height: 8),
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
                      (p) =>
                          p['id'] == project && (p['client'] ?? '').isNotEmpty,
                    )) {
                  project = null;
                  task = null;
                }
              }),
            ),
            PickField(
              title: 'Status',
              icon: PhosphorIconsDuotone.radioButton,
              value: status,
              choices: _choices([
                'Scheduled',
                'Confirmed',
                'Completed',
                if (admin && row != null) 'Cancelled',
              ]),
              onPick: (v) => setState(() => status = v!),
            ),
          ],
        ),
      ),
      _Ticket(
        _sky,
        Column(
          children: [
            Row(
              children: [
                PhosphorIcon(
                  PhosphorIconsDuotone.clock,
                  color: Theme.of(context).colorScheme.onSurface,
                  size: 19,
                ),
                const SizedBox(width: 8),
                Expanded(child: Text(tz.local.name)),
                TextButton.icon(
                  style: TextButton.styleFrom(
                    foregroundColor: Theme.of(context).colorScheme.onSurface,
                  ),
                  onPressed: () => setState(() {
                    allDay = !allDay;
                    if (!allDay && !end.isAfter(start)) {
                      end = start.add(const Duration(hours: 1));
                    }
                  }),
                  icon: PhosphorIcon(
                    allDay
                        ? PhosphorIconsDuotone.checkSquare
                        : PhosphorIconsDuotone.square,
                  ),
                  label: const Text('All day'),
                ),
              ],
            ),
            const SizedBox(height: 8),
            moment(true),
            const SizedBox(height: 8),
            moment(false),
          ],
        ),
      ),
      const SizedBox(height: 8),
      Panel(
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('People & place', style: _display(24)),
            const SizedBox(height: 8),
            if (admin)
              PickField(
                title: 'Organizer',
                icon: PhosphorIconsDuotone.userCircle,
                value: organizer,
                choices: people,
                onPick: (v) => setState(() => organizer = v!),
              )
            else
              Text('Organizer · ${widget.me['name']}'),
            _PeopleField(
              title: visit ? 'Engineers' : 'Participants',
              people: people,
              value: participants,
              onChanged: (v) => setState(() => participants = v),
            ),
            const Divider(),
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
              label: visit ? 'Destination' : 'Location',
              hint: 'e.g. Jakarta office, floor 3',
              controller: location,
            ),
          ],
        ),
      ),
      Panel(
        Column(
          children: [
            _WorkField(
              label: 'Description',
              hint: 'Agenda, preparation or access details',
              controller: description,
              lines: 3,
            ),
            const SizedBox(height: 16),
            _WorkField(
              label: 'Meeting links',
              hint: 'Meet, Zoom, Teams or Webex URLs, one per line',
              controller: links,
              lines: 2,
              urls: true,
            ),
            if (row != null ||
                status == 'Completed' ||
                notes.text.isNotEmpty) ...[
              const SizedBox(height: 16),
              _WorkField(
                label: 'Meeting notes',
                hint: 'Decisions and next steps',
                controller: notes,
                lines: 3,
              ),
            ],
          ],
        ),
      ),
    ],
  );
}
