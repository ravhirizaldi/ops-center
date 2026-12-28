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
    this.event,
    this.activity,
  });
  final String day, member;
  final bool admin;
  final RowData settings;
  final List<RowData> projects, tasks, events;
  final RowData? task, event, activity;
  @override
  State<ActivityForm> createState() => _ActivityFormState();
}

class _ActivityFormState extends State<ActivityForm> {
  late final row = widget.activity;
  late final key =
      'draft:${widget.member}:${widget.day}:${widget.task?['id'] ?? widget.event?['id'] ?? 'work'}';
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
      'links',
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
  final photos = <Uint8List>[];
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
    'links': _links(text['links']!.text),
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
    restore();
  }

  @override
  void dispose() {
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
      final raw = row == null ? await vault.read(key: key) : null;
      if (!mounted) return;
      final data = row ?? (raw == null ? null : jsonDecode(raw) as RowData);
      if (data == null) return;
      day = data['date'] ?? day;
      selectProject(data['project']);
      task = data['task'];
      event = data['event'];
      for (final entry in text.entries) {
        final value = data[entry.key];
        if (value != null) {
          entry.value.text = value is List ? value.join('\n') : value;
        }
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
    if (busy) return;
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
      for (final link in _links(text['links']!.text)) {
        final url = Uri.tryParse(link);
        if (url == null ||
            !['https', 'http'].contains(url.scheme) ||
            url.host.isEmpty) {
          return notify(
            context,
            'Use a full http:// or https:// reference URL.',
          );
        }
      }
    }
    setState(() => busy = true);
    try {
      if (draft) {
        await vault.write(key: key, value: jsonEncode(fields));
        if (mounted) {
          notify(context, 'Draft saved on this phone.', kind: Notice.success);
        }
      } else {
        saved ??= (await api(
          row == null ? 'daily' : 'daily/${row!['id']}',
          method: row == null ? 'POST' : 'PUT',
          body: fields,
        ))['id'];
        while (photos.isNotEmpty) {
          await api('daily/$saved/files', method: 'POST', photo: photos.first);
          photos.removeAt(0);
        }
        if (row == null) await vault.delete(key: key);
      }
      if (mounted) Navigator.pop(context, draft ? null : day);
    } catch (e) {
      if (mounted) {
        notify(
          context,
          saved == null
              ? message(e)
              : photos.isEmpty
              ? 'Activity saved. Retry clearing the local draft.'
              : 'Activity saved. Photo upload failed. ${message(e)}',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> capture(ImageSource source) async {
    FocusScope.of(context).unfocus();
    try {
      final image = await ImagePicker().pickImage(
        source: source,
        imageQuality: 82,
        maxWidth: 2048,
        maxHeight: 2048,
      );
      if (image == null) return;
      final bytes = await image.readAsBytes();
      if (mounted) setState(() => photos.add(bytes));
    } catch (_) {
      if (mounted) {
        notify(
          context,
          'Could not add the photo. Check camera or photo access.',
        );
      }
    }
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
    return Expanded(
      child: OutlinedButton.icon(
        style: OutlinedButton.styleFrom(
          foregroundColor: Theme.of(context).colorScheme.onSurface,
          backgroundColor: Theme.of(context).colorScheme.surface,
          padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 8),
          minimumSize: const Size(48, 56),
          side: BorderSide.none,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(15),
          ),
        ),
        icon: const PhosphorIcon(PhosphorIconsDuotone.clock, size: 19),
        onPressed: () async {
          FocusScope.of(context).unfocus();
          final result = await pickMoment(
            context,
            from ? 'Start time' : 'End time',
            value.isEmpty ? now() : DateTime.parse('${day}T$value'),
            time: true,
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
        label: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              from ? 'Start time' : 'End time',
              style: const TextStyle(fontSize: 13),
            ),
            if (value.isNotEmpty)
              Text(
                value,
                style: times.copyWith(
                  fontSize: 17,
                  fontWeight: FontWeight.w600,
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
    padding: const EdgeInsets.only(top: 14),
    child: _WorkField(
      label: label,
      hint: hint,
      controller: text[key]!,
      lines: lines,
      enabled: enabled,
      urls: key == 'links',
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
    return Panel(
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          InkWell(
            onTap: () => setState(() => expanded = !expanded),
            child: Row(
              children: [
                PhosphorIcon(
                  PhosphorIconsDuotone.briefcase,
                  color: Theme.of(context).colorScheme.primary,
                ),
                const SizedBox(width: 12),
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
          if (expanded) ...[
            const SizedBox(height: 12),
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
                  for (final s in [
                    ..._taskStates,
                    if (widget.admin) 'Cancelled',
                  ])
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
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final date = DateTime.parse(day);
    final matches = widget.events.where(
      (e) => e['id'] == event || onDay(e, date),
    );
    return _Editor(
      tint: _butter,
      title: row == null ? 'Log activity' : 'Edit activity',
      busy: busy,
      dirty: () =>
          photos.isNotEmpty || (saved == null && jsonEncode(fields) != initial),
      draft: row == null && saved == null && photos.isEmpty
          ? () => save(true)
          : null,
      action: saved == null
          ? (row == null ? 'Save activity' : 'Save changes')
          : photos.isEmpty
          ? 'Finish'
          : 'Retry upload',
      save: () => save(false),
      children: [
        IgnorePointer(
          ignoring: saved != null,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _Ticket(
                _butter,
                Column(
                  children: [
                    TextButton(
                      style: TextButton.styleFrom(
                        foregroundColor: Theme.of(context)
                            .colorScheme
                            .onSurface,
                        padding: EdgeInsets.zero,
                      ),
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
                              style: _display(19),
                            ),
                          ),
                          const PhosphorIcon(
                            PhosphorIconsBold.caretDown,
                            size: 16,
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        picker(true),
                        const SizedBox(width: 10),
                        picker(false),
                      ],
                    ),
                    if (start.isNotEmpty || end.isNotEmpty)
                      TextButton(
                        onPressed: () => setState(() {
                          start = '';
                          end = '';
                        }),
                        child: const Text('Clear times'),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              Panel(
                Column(
                  children: [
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
                      const SizedBox(height: 16),
                    ],
                    _WorkField(
                      label: 'Activity title',
                      hint: 'e.g. Backup verification',
                      controller: text['title']!,
                      focusNode: titleFocus,
                      error: missingTitle ? 'Enter an activity title.' : null,
                      onChanged: (v) {
                        if (missingTitle && v.trim().isNotEmpty) {
                          setState(() => missingTitle = false);
                        }
                      },
                    ),
                    const SizedBox(height: 6),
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
                      title: 'Category',
                      value: category,
                      icon: PhosphorIconsDuotone.stack,
                      choices: _choices([...categories, category]),
                      onPick: (v) => setState(() => category = v!),
                    ),
                    PickField(
                      title: 'Request source',
                      value: source,
                      icon: PhosphorIconsDuotone.tag,
                      choices: _choices([...sources, source]),
                      onPick: (v) => setState(() => source = v!),
                    ),
                  ],
                ),
              ),
              Panel(
                Column(
                  children: [
                    const SizedBox(height: 4),
                    _WorkField(
                      label: 'Work performed',
                      hint: 'e.g. Restored the latest backup and verified the files.',
                      controller: text['performed']!,
                      lines: 3,
                    ),
                    const SizedBox(height: 16),
                    field(
                      'result',
                      'Result or remarks',
                      'e.g. All files restored successfully.',
                      lines: 2,
                    ),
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
                  ],
                ),
              ),
              workContext(),
              Panel(
                Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _WorkField(
                      label: 'Reference URLs',
                      hint: 'Paste one link per line',
                      controller: text['links']!,
                      lines: 2,
                      urls: true,
                    ),
                    for (final file in row?['files'] ?? []) _Attachment(file),
                    if (widget.settings['enableUploads'] != false) ...[
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: FilledButton.tonalIcon(
                              onPressed: () => capture(ImageSource.camera),
                              icon: const PhosphorIcon(
                                PhosphorIconsDuotone.cameraPlus,
                              ),
                              label: const Text('Camera'),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: TextButton.icon(
                              onPressed: () => capture(ImageSource.gallery),
                              icon: const PhosphorIcon(
                                PhosphorIconsDuotone.image,
                              ),
                              label: const Text('Gallery'),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
        for (final photo in photos)
          Panel(
            Row(
              children: [
                Expanded(
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(14),
                    child: Image.memory(
                      photo,
                      height: 130,
                      cacheHeight: 300,
                      fit: BoxFit.cover,
                    ),
                  ),
                ),
                IconButton(
                  tooltip: 'Remove photo',
                  onPressed: () => setState(() => photos.remove(photo)),
                  icon: const PhosphorIcon(PhosphorIconsDuotone.trash),
                ),
              ],
            ),
          ),
      ],
    );
  }
}
