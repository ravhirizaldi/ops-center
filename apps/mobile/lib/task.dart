part of 'main.dart';

class _TaskPreview extends StatefulWidget {
  const _TaskPreview(this.work, this.task);
  final _WorkspaceState work;
  final RowData task;
  @override
  State<_TaskPreview> createState() => _TaskPreviewState();
}

class _TaskPreviewState extends State<_TaskPreview> {
  late final work = widget.work;
  late RowData task = widget.task;
  bool busy = false;
  String? error;

  Future<void> update(RowData changes) async {
    if (busy || !work.canEditTask(task)) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final saved = await api(
        'tasks/${task['id']}',
        method: 'PUT',
        body: {...task, ...changes},
      );
      if (mounted) setState(() => task = saved);
      if (work.mounted) work.load();
    } catch (e) {
      if (mounted) {
        setState(() => error = message(e));
      } else if (work.mounted) {
        notify(work.context, message(e), kind: Notice.error);
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final editable = work.canEditTask(task);
    final items = (task['checklist'] as List? ?? []).cast<RowData>();
    final done = items.where((i) => i['done'] == true).length;
    final today = dateKey(now());
    final due = task['end'] as String;
    final overdue =
        !['Done', 'Cancelled'].contains(task['status']) &&
        due.compareTo(today) < 0;
    final assignee = work.name(task['assignee']);
    final collaborators = (task['collaborators'] as List).map(work.name);
    final status = StatusTag(task['status'], color: colors.onSurface);
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Flexible(
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: _pageColor(context, _lilac),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      work.detailLine(
                        PhosphorIconsDuotone.folderOpen,
                        work.project(task['project']),
                        color: colors.onSurface,
                      ),
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 12,
                        runSpacing: 8,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          if (editable)
                            Material(
                              color: colors.surface,
                              borderRadius: BorderRadius.circular(14),
                              child: PopupMenuButton<String>(
                                tooltip: 'Task status',
                                enabled: !busy,
                                initialValue: task['status'],
                                itemBuilder: (_) => [
                                  for (final s in _taskStates)
                                    PopupMenuItem(value: s, child: Text(s)),
                                ],
                                onSelected: (s) {
                                  if (s != task['status']) {
                                    update({'status': s});
                                  }
                                },
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 14,
                                  ),
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      status,
                                      const SizedBox(width: 8),
                                      const PhosphorIcon(
                                        PhosphorIconsBold.caretDown,
                                        size: 14,
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            )
                          else
                            status,
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const PhosphorIcon(
                                PhosphorIconsDuotone.flag,
                                size: 18,
                              ),
                              const SizedBox(width: 6),
                              Text(
                                '${task['priority']} priority',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                      Divider(
                        height: 28,
                        color: colors.onSurface.withValues(alpha: .18),
                      ),
                      Row(
                        children: [
                          for (final k in ['start', 'end']) ...[
                            if (k == 'end')
                              const Padding(
                                padding: EdgeInsets.symmetric(horizontal: 12),
                                child: PhosphorIcon(
                                  PhosphorIconsBold.arrowRight,
                                  size: 18,
                                ),
                              ),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    k == 'start'
                                        ? 'Start'
                                        : overdue
                                        ? 'Overdue'
                                        : due == today
                                        ? 'Due today'
                                        : 'Due',
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w500,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  FittedBox(
                                    fit: BoxFit.scaleDown,
                                    child: Text(
                                      DateFormat('d MMM y')
                                          .format(DateTime.parse(task[k])),
                                      style: _display(20),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ],
                      ),
                    ],
                  ),
                ),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: CircleAvatar(
                    backgroundColor: _mint,
                    foregroundColor: _ink,
                    child: Text(assignee.characters.first.toUpperCase()),
                  ),
                  title: Text(
                    assignee,
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  subtitle: Text(
                    collaborators.isEmpty
                        ? 'Assignee'
                        : 'With ${collaborators.join(', ')}',
                    style: TextStyle(color: colors.onSurfaceVariant),
                  ),
                ),
                if ((task['estimated'] ?? 0) > 0 || (task['spent'] ?? 0) > 0)
                  work.detailLine(
                    PhosphorIconsDuotone.clock,
                    '${task['spent'] ?? 0}h spent · ${task['estimated'] ?? 0}h estimated',
                  ),
                if ((task['description'] ?? '').isNotEmpty) ...[
                  const SizedBox(height: 8),
                  SelectableText(
                    task['description'],
                    style: TextStyle(
                      fontSize: 16,
                      height: 1.45,
                      color: colors.onSurface,
                    ),
                  ),
                ],
                if (items.isNotEmpty) ...[
                  const SizedBox(height: 20),
                  Row(
                    children: [
                      Expanded(child: Text('Checklist', style: _display(21))),
                      Text(
                        '$done of ${items.length} done',
                        style: times.copyWith(fontWeight: FontWeight.w600),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  LinearProgressIndicator(
                    value: done / items.length,
                    minHeight: 8,
                    borderRadius: BorderRadius.circular(8),
                    color: _recoveryColor(colors),
                    backgroundColor: colors.outlineVariant,
                  ),
                  const SizedBox(height: 8),
                  for (final (i, item) in items.indexed)
                    CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      activeColor: _recoveryColor(colors),
                      checkColor: colors.brightness == Brightness.dark
                          ? _ink
                          : Colors.white,
                      title: Text(
                        item['label'],
                        style: TextStyle(
                          color: colors.onSurface,
                          decoration: item['done']
                              ? TextDecoration.lineThrough
                              : null,
                        ),
                      ),
                      value: item['done'],
                      onChanged: !editable || busy
                          ? null
                          : (v) => update({
                              'checklist': [...items]
                                ..[i] = {...item, 'done': v},
                            }),
                    ),
                ],
                for (final f in task['files'] ?? []) _Attachment(f),
                const SizedBox(height: 8),
              ],
            ),
          ),
        ),
        if (error != null) Text(error!, style: TextStyle(color: colors.error)),
        if (busy)
          const LinearProgressIndicator(minHeight: 2)
        else
          const Divider(height: 2),
        const SizedBox(height: 12),
        Row(
          children: [
            IconButton.outlined(
              tooltip: 'Discussion & files',
              onPressed: busy
                  ? null
                  : () {
                      Navigator.pop(context);
                      work.discussion('tasks', task, editable);
                    },
              icon: const PhosphorIcon(PhosphorIconsDuotone.chatCircle),
            ),
            if (editable) ...[
              const SizedBox(width: 8),
              IconButton.outlined(
                tooltip: 'Edit task',
                onPressed: busy
                    ? null
                    : () {
                        Navigator.pop(context);
                        work.editTask(task);
                      },
                icon: const PhosphorIcon(PhosphorIconsDuotone.notePencil),
              ),
            ],
            const SizedBox(width: 12),
            Expanded(
              child: FilledButton.icon(
                icon: const PhosphorIcon(
                  PhosphorIconsDuotone.notebook,
                  size: 20,
                ),
                label: const Text('Log activity'),
                onPressed: busy
                    ? null
                    : () {
                        Navigator.pop(context);
                        work.add(task: task);
                      },
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _TaskEditor extends StatefulWidget {
  const _TaskEditor(this.work, this.task);
  final _WorkspaceState work;
  final RowData? task;
  @override
  State<_TaskEditor> createState() => _TaskEditorState();
}

class _TaskEditorState extends State<_TaskEditor> {
  late final work = widget.work, row = widget.task;
  late final title = TextEditingController(text: row?['title']);
  late final description = TextEditingController(text: row?['description']);
  late final checklist = [
    for (final item in row?['checklist'] ?? [])
      (TextEditingController(text: item['label']), item['done'] == true),
  ];
  late Set<String> members = Set<String>.from(row?['collaborators'] ?? []);
  late String assignee = row?['assignee'] ?? work.me['id'],
      status = row?['status'] ?? 'To Do',
      priority =
          row?['priority'] ?? work.settings['defaultPriority'] ?? 'Medium',
      start = row?['start'] ?? dateKey(now()),
      end = row?['end'] ?? start;
  late String? project = row?['project'];
  bool busy = false;
  late final String initial;
  RowData get fields => {
    ...?row,
    'title': title.text.trim(),
    'description': description.text,
    'assignee': assignee,
    'project': project,
    'status': status,
    'priority': priority,
    'start': start,
    'end': end,
    'collaborators': members.toList(),
    'checklist': [
      for (final (label, done) in checklist)
        if (label.text.trim().isNotEmpty)
          {'label': label.text.trim(), 'done': done},
    ],
  };
  @override
  void initState() {
    super.initState();
    initial = jsonEncode(fields);
  }

  @override
  void dispose() {
    title.dispose();
    description.dispose();
    for (final (label, _) in checklist) {
      label.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    if (busy) return;
    if (title.text.trim().isEmpty) {
      return notify(context, 'Enter a task title.');
    }
    if (end.compareTo(start) < 0) {
      return notify(context, 'Due date must be on or after the start.');
    }
    if (checklist.any((item) => item.$1.text.trim().isEmpty)) {
      return notify(context, 'Complete or remove the empty checklist item.');
    }
    setState(() => busy = true);
    try {
      final saved = await api(
        row == null ? 'tasks' : 'tasks/${row!['id']}',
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

  Widget date(bool first) {
    final current = DateTime.parse(first ? start : end);
    final label = first ? 'Start' : 'Due';
    return Material(
      color: _pageColor(context, first ? _sky : _lilac),
      borderRadius: BorderRadius.circular(16),
      clipBehavior: Clip.antiAlias,
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 12),
        title: Row(
          children: [
            Expanded(child: Text(label, style: const TextStyle(fontSize: 14))),
            const PhosphorIcon(PhosphorIconsDuotone.calendarDots, size: 18),
          ],
        ),
        subtitle: FittedBox(
          alignment: Alignment.centerLeft,
          fit: BoxFit.scaleDown,
          child: Text(
            DateFormat('d MMM y').format(current),
            style: _display(19, color: Theme.of(context).colorScheme.onSurface),
          ),
        ),
        onTap: () async {
          final day = await pickMoment(context, '$label date', current);
          if (mounted && day != null) {
            setState(() {
              if (first) start = dateKey(day);
              if (!first || start.compareTo(end) > 0) end = dateKey(day);
            });
          }
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final people = <String, String>{
      for (final u in work.users)
        if (u['active'] == true ||
            members.contains(u['id']) ||
            u['id'] == assignee)
          u['id']: u['name'],
    };
    return _Editor(
      tint: _lilac,
      title: row == null ? 'New task' : 'Edit task',
      action: row == null ? 'Create task' : 'Save changes',
      busy: busy,
      dirty: () => jsonEncode(fields) != initial,
      save: save,
      children: [
        _WorkField(
          label: 'Task title',
          hint: 'What needs doing?',
          controller: title,
        ),
        const SizedBox(height: 16),
        Row(
          children: [
            Expanded(child: date(true)),
            const SizedBox(width: 12),
            Expanded(child: date(false)),
          ],
        ),
        work.heading('Ownership'),
        PickField(
          title: 'Project',
          icon: PhosphorIconsDuotone.folderOpen,
          value: project,
          choices: {
            null: 'General',
            for (final p in work.projects)
              if (p['archived'] != true || project == p['id'])
                p['id']: p['name'],
          },
          onPick: (v) => setState(() => project = v),
        ),
        PickField(
          title: 'Assignee',
          icon: PhosphorIconsDuotone.userCircle,
          value: assignee,
          choices: people,
          onPick: (v) => setState(() {
            assignee = v!;
            members.remove(v);
          }),
        ),
        _PeopleField(
          title: 'Collaborators',
          people: {...people}..remove(assignee),
          value: members,
          onChanged: (v) => setState(() => members = v),
        ),
        work.heading('Progress'),
        PickField(
          title: 'Priority',
          icon: PhosphorIconsDuotone.flag,
          value: priority,
          choices: {
            for (final p in ['Low', 'Medium', 'High', 'Critical']) p: p,
          },
          onPick: (v) => setState(() => priority = v!),
        ),
        PickField(
          title: 'Status',
          icon: PhosphorIconsDuotone.radioButton,
          value: status,
          choices: {
            for (final s in _taskStates) s: s,
            if (work.admin) 'Cancelled': 'Cancelled',
          },
          onPick: (v) => setState(() => status = v!),
        ),
        const SizedBox(height: 20),
        _WorkField(
          label: 'Description',
          hint: 'Context, links and acceptance criteria',
          controller: description,
          lines: 4,
        ),
        work.heading('Checklist'),
        for (final (i, (label, done)) in checklist.indexed)
          Row(
            key: ObjectKey(label),
            children: [
              Checkbox(
                value: done,
                onChanged: (v) => setState(() => checklist[i] = (label, v!)),
              ),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  child: TextField(
                    controller: label,
                    decoration: InputDecoration(labelText: 'Item ${i + 1}'),
                  ),
                ),
              ),
              IconButton(
                tooltip: 'Remove item',
                onPressed: () =>
                    setState(() => checklist.removeAt(i).$1.dispose()),
                icon: const PhosphorIcon(PhosphorIconsBold.x),
              ),
            ],
          ),
        if (checklist.length < 80)
          TextButton.icon(
            onPressed: () =>
                setState(() => checklist.add((TextEditingController(), false))),
            icon: const PhosphorIcon(PhosphorIconsBold.plus),
            label: const Text('Add item'),
          ),
      ],
    );
  }
}
