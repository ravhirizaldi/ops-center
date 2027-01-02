part of 'main.dart';

class ActivityForm extends StatefulWidget {
  const ActivityForm({
    super.key,
    required this.day,
    required this.member,
    required this.admin,
    required this.settings,
    required this.projects,
    required this.tasks,
    required this.events,
    this.task,
    this.invitation,
    this.event,
    this.activity,
  });
  final String day, member;
  final bool admin;
  final RowData settings;
  final List<RowData> projects, tasks, events;
  final RowData? task, event, activity, invitation;
  @override
  State<ActivityForm> createState() => _ActivityFormState();
}

class _ActivityFormState extends State<ActivityForm>
    with WidgetsBindingObserver {
  late final row = widget.activity;
  late final key =
      'draft:${widget.member}:${widget.day}:${widget.task?['id'] ?? widget.event?['id'] ?? 'work'}';
  String get _draftKey => widget.invitation != null
      ? '$key:${widget.invitation!['id']}'
      : row == null
      ? key
      : draftKey('activity', widget.member, row!['id']);
  final text = {
    for (final k in [
      'title',
      'performed',
      'request',
      'result',
      'followUp',
      'ticket',
      'client',
      'location',
    ])
      k: TextEditingController(),
  };
  final titleFocus = FocusNode();
  late final categories = List<String>.from(
    widget.settings['activityCategories'],
  );
  late final sources = List<String>.from(widget.settings['requestSources']);
  String fallback(List<String> values) =>
      values.contains('Other') ? 'Other' : values.first;
  late String category = fallback(categories),
      source = fallback(sources),
      day = widget.day;
  String start = '',
      end = '',
      status = 'Completed',
      mode = 'Unspecified',
      initial = '';
  String? project, task, event, taskStatus, saved;
  bool busy = true,
      follow = false,
      charge = false,
      missingTitle = false,
      expanded = false;
  final pending = <XFile>[];
  // Daily edits replace all references, including links added on the web.
  List<String> links = const [];
  bool picking = false;
  RowData? get service =>
      widget.projects.where((p) => p['id'] == project).firstOrNull;
  RowData? get linked => widget.tasks.where((t) => t['id'] == task).firstOrNull;
  bool get inContract {
    final p = service;
    return p != null &&
        p['deliveryModel'] == 'Recurring service' &&
        (p['allocatedHours'] ?? 0) > 0 &&
        p['contractStart'] != null &&
        p['contractEnd'] != null &&
        day.compareTo(p['contractStart']) >= 0 &&
        day.compareTo(p['contractEnd']) <= 0;
  }

  RowData get fields => {
    if (row != null) 'version': row!['version'],
    for (final entry in text.entries) entry.key: entry.value.text.trim(),
    'links': links,
    'date': day,
    'startTime': start,
    'endTime': end,
    'category': category,
    'source': source,
    'status': status,
    'required': follow,
    'workMode': mode,
    'chargeable': charge,
    'project': project,
    'task': task,
    'event': event,
    if (taskStatus != null && linked != null) ...{
      'taskStatus': taskStatus,
      'taskVersion': linked!['version'],
    },
  };
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    restore();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if ((state == AppLifecycleState.paused ||
            state == AppLifecycleState.inactive) &&
        !busy &&
        saved == null &&
        pending.isEmpty &&
        jsonEncode(fields) != initial) {
      writeDraft(_draftKey, jsonEncode(fields));
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    titleFocus.dispose();
    for (final c in text.values) {
      c.dispose();
    }
    super.dispose();
  }

  void selectProject(String? id) {
    project = id;
    task = null;
    taskStatus = null;
    charge = false;
    text['client']!.text = service?['client'] ?? '';
  }

  void fillEvent(RowData e) {
    event = e['id'];
    selectProject(e['project']);
    if (widget.tasks.any(
      (t) => t['id'] == e['task'] && t['project'] == project,
    )) {
      task = e['task'];
    }
    for (final entry in const {
      'title': 'title',
      'location': 'location',
      'request': 'description',
    }.entries) {
      if (text[entry.key]!.text.isEmpty) {
        text[entry.key]!.text = e[entry.value] ?? '';
      }
    }
    if (categories.contains(e['type'])) category = e['type'];
    if (e['type'] == 'Onsite Visit') mode = 'Onsite';
    if (!e['allDay'] && start.isEmpty && end.isEmpty) {
      start = dateKey(local(e['start'])) == day ? clock(e['start']) : '00:00';
      if (dateKey(local(e['end'])) == day &&
          clock(e['end']).compareTo(start) > 0) {
        end = clock(e['end']);
      }
    }
  }

  Future<void> restore() async {
    try {
      if (widget.task != null) {
        selectProject(widget.task!['project']);
        task = widget.task!['id'];
        text['title']!.text = widget.task!['title'];
      }
      if (widget.event != null) fillEvent(widget.event!);
      final invite = widget.invitation;
      if (invite != null) {
        text['title']!.text = invite['title'];
        start = invite['startTime'];
        end = invite['endTime'];
        if (invite['onsite'] == 1) mode = 'Onsite';
      }
      final raw = await readDraft(_draftKey);
      if (!mounted) return;
      final draft = recordDraft(context, row, raw);
      final data = row == null
          ? draft
          : draft == null
          ? row
          : {...row!, ...draft};
      if (data == null) return;
      day = data['date'] ?? day;
      selectProject(data['project']);
      task = data['task'];
      event = data['event'];
      links = List<String>.from(data['links'] ?? const []);
      for (final entry in text.entries) {
        final value = data[entry.key];
        if (value != null) entry.value.text = value;
      }
      start = data['startTime'] ?? '';
      end = data['endTime'] ?? '';
      if (row != null || categories.contains(data['category'])) {
        category = data['category'];
      }
      if (row != null || sources.contains(data['source'])) {
        source = data['source'];
      }
      status = data['status'] ?? status;
      mode = data['workMode'] ?? mode;
      follow = data['required'] == true;
      charge = data['chargeable'] == true;
      if (linked != null && data['taskVersion'] == linked!['version']) {
        taskStatus = data['taskStatus'];
      }
      expanded = row != null || task != null || charge;
    } catch (_) {
      if (mounted) notify(context, 'Could not restore the local draft.');
    } finally {
      if (mounted) {
        setState(() {
          initial = jsonEncode(fields);
          busy = false;
        });
      }
    }
  }

  Future<void> save(bool draft) async {
    if (busy || picking) return;
    if (text['title']!.text.trim().isEmpty) {
      setState(() => missingTitle = true);
      titleFocus.requestFocus();
      return;
    }
    FocusScope.of(context).unfocus();
    if (!draft && saved == null) {
      if (end.isNotEmpty && (start.isEmpty || start.compareTo(end) >= 0)) {
        return notify(context, 'Choose a start time before the end time.');
      }
      if (charge && (start.isEmpty || end.isEmpty)) {
        return notify(context, 'Enter both times to charge service hours.');
      }
      if (charge &&
          !inContract &&
          !(row?['chargeable'] == true &&
              row?['project'] == project &&
              row?['date'] == day)) {
        return notify(context, 'Choose a date within the service contract.');
      }
    }
    setState(() => busy = true);
    try {
      if (draft) {
        await vault.write(key: _draftKey, value: jsonEncode(fields));
        if (mounted) {
          notify(context, 'Draft saved on this phone.', kind: Notice.success);
        }
      } else {
        saved ??= (await api(
          row == null ? 'daily' : 'daily/${row!['id']}',
          method: row == null ? 'POST' : 'PUT',
          body: {
            ...fields,
            if (widget.invitation != null)
              'invitation': widget.invitation!['id'],
          },
        ))['id'];
        while (pending.isNotEmpty) {
          final photo = await pending.first.readAsBytes();
          await api('daily/$saved/files', method: 'POST', photo: photo);
          pending.removeAt(0);
          if (mounted) setState(() {});
        }
        await vault.delete(key: _draftKey);
      }
      if (mounted) Navigator.pop(context, draft ? null : day);
    } catch (e) {
      if (mounted) {
        notify(
          context,
          saved == null
              ? message(e)
              : pending.isEmpty
              ? 'Activity saved. Retry clearing the local draft.'
              : 'Activity saved. Photo upload failed. ${message(e)}',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> capture(ImageSource source) async {
    if (busy || picking || saved != null) return;
    FocusScope.of(context).unfocus();
    setState(() => picking = true);
    try {
      final picker = ImagePicker();
      if (source == ImageSource.gallery) {
        pending.addAll(
          await picker.pickMultiImage(
            imageQuality: 82,
            maxWidth: 2048,
            maxHeight: 2048,
          ),
        );
      } else {
        final photo = await picker.pickImage(
          source: source,
          imageQuality: 82,
          maxWidth: 2048,
          maxHeight: 2048,
        );
        if (photo != null) pending.add(photo);
      }
    } catch (_) {
      if (mounted) {
        notify(context, 'Could not add photos. Check camera or photo access.');
      }
    } finally {
      if (mounted) setState(() => picking = false);
    }
  }

  Widget photoStrip() => SizedBox(
    height: 88,
    child: ListView.builder(
      scrollDirection: Axis.horizontal,
      itemExtent: 80,
      itemCount: pending.length,
      itemBuilder: (context, i) {
        final photo = pending[i];
        return Stack(
          key: ObjectKey(photo),
          children: [
            Positioned(
              top: 8,
              left: 0,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: Image.file(
                  File(photo.path),
                  width: 72,
                  height: 72,
                  cacheWidth: 224,
                  fit: BoxFit.cover,
                  semanticLabel: 'Photo ${i + 1} of ${pending.length}',
                  errorBuilder: (_, _, _) => const SizedBox.square(
                    dimension: 72,
                    child: Icon(Icons.broken_image_outlined),
                  ),
                ),
              ),
            ),
            Positioned(
              top: 0,
              right: 0,
              child: IconButton(
                tooltip: 'Remove photo ${i + 1}',
                onPressed: busy || picking
                    ? null
                    : () => setState(() => pending.remove(photo)),
                icon: const CircleAvatar(
                  radius: 12,
                  backgroundColor: _ink,
                  child: Icon(
                    Icons.close_rounded,
                    size: 16,
                    color: Colors.white,
                  ),
                ),
              ),
            ),
          ],
        );
      },
    ),
  );

  Widget activityBar(ColorScheme c) {
    final action = saved == null
        ? (row == null ? 'Save activity' : 'Save changes')
        : pending.isEmpty
        ? 'Finish'
        : 'Retry upload';
    final compact =
        MediaQuery.sizeOf(context).width < 360 ||
        MediaQuery.textScalerOf(context).scale(16) > 18;
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (pending.isNotEmpty) photoStrip(),
        Row(
          children: [
            if (widget.settings['enableUploads'] != false && saved == null) ...[
              Material(
                color: c.primary.withValues(alpha: .10),
                shape: const StadiumBorder(),
                child: Row(
                  children: [
                    for (final (source, label, icon) in [
                      (
                        ImageSource.camera,
                        'Camera',
                        PhosphorIconsDuotone.cameraPlus,
                      ),
                      (
                        ImageSource.gallery,
                        'Gallery',
                        PhosphorIconsDuotone.imagesSquare,
                      ),
                    ])
                      IconButton(
                        tooltip: label,
                        style: IconButton.styleFrom(
                          minimumSize: const Size.square(56),
                          foregroundColor: c.primary,
                        ),
                        onPressed: busy || picking
                            ? null
                            : () => capture(source),
                        icon: Badge.count(
                          count: pending.length,
                          isLabelVisible:
                              source == ImageSource.gallery &&
                              pending.isNotEmpty,
                          backgroundColor: c.primary,
                          textColor: c.onPrimary,
                          child: PhosphorIcon(icon, size: 26),
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
            ],
            Expanded(
              child: _EditorSave(
                action,
                _blue,
                busy || picking ? null : () => save(false),
                icon: saved != null && pending.isNotEmpty
                    ? const Icon(Icons.refresh_rounded)
                    : compact
                    ? const Icon(Icons.check_rounded, size: 20)
                    : _art('orbi-salute', width: 48, height: 36),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Future<void> changeDay() async {
    FocusScope.of(context).unfocus();
    final result = await pickMoment(
      context,
      'Activity date',
      DateTime.parse(day),
      latest: DateUtils.dateOnly(now()),
    );
    if (result == null || !mounted || day == dateKey(result)) return;
    setState(() {
      day = dateKey(result);
      charge = false;
      if (!widget.events.any((e) => e['id'] == event && onDay(e, result))) {
        event = null;
      }
    });
  }

  Widget picker(bool from) {
    final value = from ? start : end;
    final c = Theme.of(context).colorScheme;
    return Expanded(
      child: TextButton(
        style: TextButton.styleFrom(
          padding: const EdgeInsets.symmetric(vertical: 12),
        ),
        onPressed: () async {
          FocusScope.of(context).unfocus();
          final result = await pickMoment(
            context,
            from ? 'Start time' : 'End time',
            DateTime.parse(
              '${day}T${value.isEmpty ? DateFormat.Hm().format(now()) : value}',
            ),
            time: true,
            start: from || start.isEmpty
                ? null
                : DateTime.parse('${day}T$start'),
          );
          if (!mounted || result == null) return;
          setState(() {
            if (from) {
              start = DateFormat.Hm().format(result);
            } else {
              end = DateFormat.Hm().format(result);
            }
          });
        },
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(
                  from ? Icons.schedule_rounded : Icons.timelapse_rounded,
                  size: 16,
                ),
                const SizedBox(width: 6),
                Flexible(
                  child: Text(
                    from ? 'Start time' : 'End time',
                    style: _homeText(13, color: c.onSurfaceVariant),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 4),
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                value.isEmpty ? '--:--' : value,
                style: times.copyWith(
                  fontSize: 26,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget field(
    String key,
    String label,
    String hint, {
    int lines = 1,
    bool enabled = true,
  }) => Padding(
    padding: const EdgeInsets.only(top: 16),
    child: _WorkField(
      label: label,
      hint: hint,
      controller: text[key]!,
      lines: lines,
      enabled: enabled,
    ),
  );
  Widget workContext() {
    final t = linked, p = service;
    final canChange =
        t != null &&
        (widget.admin ||
            [
              t['creator'],
              t['assignee'],
              p?['owner'],
              ...t['collaborators'],
            ].contains(widget.member));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        InkWell(
          onTap: () => setState(() => expanded = !expanded),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Row(
              children: [
                PhosphorIcon(
                  PhosphorIconsDuotone.briefcase,
                  color: Theme.of(context).colorScheme.primary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Work context',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        t?['title'] ??
                            p?['name'] ??
                            'Client, project, task and ticket',
                        style: TextStyle(
                          color: Theme.of(context).colorScheme.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
                ),
                PhosphorIcon(
                  expanded
                      ? PhosphorIconsBold.caretUp
                      : PhosphorIconsBold.caretDown,
                  size: 18,
                ),
              ],
            ),
          ),
        ),
        if (expanded) ...[
          const SizedBox(height: 8),
          _ProjectFields(
            projects: widget.projects,
            tasks: widget.tasks,
            project: project,
            task: task,
            onProject: (v) => setState(() => selectProject(v)),
            onTask: (v) => setState(() {
              task = v;
              taskStatus = null;
            }),
          ),
          if (canChange)
            PickField(
              title: 'Update task status',
              icon: PhosphorIconsDuotone.radioButton,
              value: taskStatus,
              choices: {
                null: 'Keep ${t['status']}',
                for (final s in [..._taskStates, if (widget.admin) 'Cancelled'])
                  if (s != t['status']) s: s,
              },
              onPick: (v) => setState(() => taskStatus = v),
            ),
          PickField(
            title: 'Work mode',
            icon: PhosphorIconsDuotone.desktop,
            value: mode,
            choices: _choices(const [
              'Onsite',
              'Remote',
              'Office',
              'Unspecified',
            ]),
            onPick: (v) => setState(() => mode = v!),
          ),
          if (inContract || charge)
            _Toggle(
              'Chargeable to service',
              charge,
              (v) => setState(() => charge = v),
            )
          else if ((p?['allocatedHours'] ?? 0) > 0)
            const Text('Outside the service contract period.'),
          field('client', 'Client', 'Client name', enabled: project == null),
          field('ticket', 'Ticket or reference', 'e.g. INC-2048'),
          field('location', 'Location or site', 'e.g. Jakarta data center'),
          field(
            'request',
            'Request description',
            'What was requested?',
            lines: 3,
          ),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final date = DateTime.parse(day);
    final c = Theme.of(context).colorScheme;
    final (from, to) = timeRange({'startTime': start, 'endTime': end}, date);
    final matches = widget.events.where(
      (e) => e['id'] == event || onDay(e, date),
    );
    return _Editor(
      title: row == null ? 'Log activity' : 'Edit activity',
      onDiscard: () => clearDraft(_draftKey),
      busy: busy || picking,
      dirty: () =>
          pending.isNotEmpty ||
          (saved == null && jsonEncode(fields) != initial),
      draft: row == null && saved == null && pending.isEmpty
          ? () => save(true)
          : null,
      footer: activityBar(c),
      children: [
        IgnorePointer(
          ignoring: saved != null,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _WorkField(
                label: 'Activity title',
                headline: true,
                hint: 'What did you do?',
                controller: text['title']!,
                focusNode: titleFocus,
                error: missingTitle ? 'Enter an activity title.' : null,
                onChanged: (v) {
                  if (missingTitle && v.trim().isNotEmpty) {
                    setState(() => missingTitle = false);
                  }
                },
              ),
              TextButton(
                style: TextButton.styleFrom(padding: EdgeInsets.zero),
                onPressed: changeDay,
                child: Row(
                  children: [
                    const PhosphorIcon(
                      PhosphorIconsDuotone.calendarDots,
                      size: 20,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        DateFormat('EEEE, d MMMM yyyy').format(date),
                        style: _homeText(15),
                      ),
                    ),
                    const PhosphorIcon(PhosphorIconsBold.caretDown, size: 16),
                  ],
                ),
              ),
              const SizedBox(height: 8),
              Material(
                color: c.primary.withValues(alpha: .08),
                borderRadius: BorderRadius.circular(16),
                child: Row(
                  children: [
                    picker(true),
                    Icon(
                      Icons.arrow_forward_rounded,
                      size: 20,
                      color: c.primary,
                    ),
                    picker(false),
                  ],
                ),
              ),
              if (start.isNotEmpty || end.isNotEmpty)
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        to > from
                            ? _duration(to - from)
                            : end.isNotEmpty
                            ? 'Check time range'
                            : '',
                        style: _homeText(14, color: c.onSurfaceVariant),
                      ),
                    ),
                    TextButton(
                      onPressed: () => setState(() {
                        start = '';
                        end = '';
                      }),
                      child: const Text('Clear times'),
                    ),
                  ],
                ),
              const SizedBox(height: 8),
              PickField(
                title: 'Category',
                value: category,
                icon: PhosphorIconsDuotone.stack,
                choices: _choices([...categories, category]),
                onPick: (v) => setState(() => category = v!),
              ),
              PickField(
                title: 'Work status',
                value: status,
                icon: PhosphorIconsDuotone.radioButton,
                choices: _choices(const [
                  'Completed',
                  'In Progress',
                  'Pending',
                  'Blocked',
                  'Cancelled',
                ]),
                onPick: (v) => setState(() => status = v!),
              ),
              PickField(
                title: 'Request source',
                value: source,
                icon: PhosphorIconsDuotone.tag,
                choices: _choices([...sources, source]),
                onPick: (v) => setState(() => source = v!),
              ),
              if (matches.isNotEmpty || event != null) ...[
                PickField(
                  title: 'Calendar event',
                  icon: PhosphorIconsDuotone.calendarCheck,
                  value: event,
                  choices: {
                    null: 'No linked event',
                    for (final e in matches)
                      e['id']:
                          '${e['allDay'] ? 'All day' : clock(e['start'])} · ${e['title']}',
                  },
                  onPick: (id) => setState(() {
                    if (id == null) {
                      event = null;
                    } else {
                      fillEvent(matches.firstWhere((e) => e['id'] == id));
                      missingTitle = false;
                    }
                  }),
                ),
              ],
              const Divider(height: 32),
              _WorkField(
                label: 'Work performed',
                hint: 'Steps you took',
                controller: text['performed']!,
                lines: 3,
              ),
              field('result', 'Result or remarks', 'What changed?', lines: 2),
              _Toggle(
                'Follow-up required',
                follow,
                (v) => setState(() => follow = v),
              ),
              if (follow || text['followUp']!.text.isNotEmpty)
                field(
                  'followUp',
                  'Follow-up actions',
                  'Next steps and who will handle them',
                  lines: 2,
                ),
              const Divider(height: 24),
              workContext(),
              if ((row?['files'] as List?)?.isNotEmpty == true) ...[
                const Divider(height: 32),
                for (final file in row!['files']) _Attachment(file),
              ],
            ],
          ),
        ),
      ],
    );
  }
}
