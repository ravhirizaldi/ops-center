part of 'main.dart';

class _TwilightPlanet extends CustomPainter {
  const _TwilightPlanet(this.colors, this.compact, this.progress);
  final ColorScheme colors;
  final bool compact;
  final double progress;

  @override
  void paint(Canvas canvas, Size size) {
    final dark = colors.brightness == Brightness.dark;
    final w = size.width;
    canvas.save();
    canvas.clipRect(Offset.zero & size);
    final paint = Paint()..strokeCap = StrokeCap.round;
    final y = compact ? 48.0 : 76.0;
    canvas.translate(
      w * (compact ? .67 : .37) + 22 * (1 - progress),
      y + 18 * (1 - progress),
    );
    canvas.rotate(-.35 + .5 * (1 - progress));
    const center = Offset.zero;
    paint
      ..style = PaintingStyle.fill
      ..color = const Color(0xffa08aeb);
    canvas.drawCircle(center, 13, paint);
    canvas.drawCircle(
      const Offset(-2, -3),
      10,
      paint..color = const Color(0xffc4b4ff),
    );
    canvas.drawCircle(
      const Offset(-4, -6),
      2.5,
      paint..color = const Color(0xffeeeaff),
    );
    canvas.drawArc(
      Rect.fromCenter(center: center, width: 42, height: 10),
      -.5,
      math.pi + 1,
      false,
      paint
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..color = dark ? _butter : const Color(0xff8061ca),
    );
    canvas.restore();
  }

  @override
  bool shouldRepaint(_TwilightPlanet old) =>
      colors != old.colors ||
      compact != old.compact ||
      progress != old.progress;
}

class _FilterCount extends StatelessWidget {
  const _FilterCount(this.label, this.count, this.selected, this.pick);
  final String label;
  final int count;
  final bool selected;
  final VoidCallback pick;
  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    final fg = selected ? c.onPrimary : c.onSurface;
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: Semantics(
        selected: selected,
        child: TextButton(
          onPressed: pick,
          style: TextButton.styleFrom(
            backgroundColor: selected ? c.primary : c.surface,
            foregroundColor: fg,
            animationDuration: motion(context),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          ),
          child: Row(
            children: [
              Text(label, style: _homeText(14)),
              const SizedBox(width: 8),
              AnimatedSwitcher(
                duration: motion(context),
                transitionBuilder: _flipDate,
                child: Text(
                  '$count',
                  key: ValueKey(count),
                  style: times.copyWith(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: selected
                        ? fg
                        : label == 'Overdue' && count > 0
                        ? c.error
                        : c.onSurfaceVariant,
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

const _priorityIcons = {
  'Low': PhosphorIconsBold.caretDown,
  'Medium': PhosphorIconsBold.equals,
  'High': PhosphorIconsBold.caretUp,
  'Critical': PhosphorIconsBold.fire,
};

Color _priorityColor(ColorScheme c, String level) => switch (level) {
  'Low' => c.brightness == Brightness.dark ? _mint : const Color(0xff00716c),
  'High' => c.brightness == Brightness.dark ? _sun : const Color(0xffb63e10),
  'Critical' => c.error,
  _ => c.primary,
};

class _TaskPriority extends StatelessWidget {
  const _TaskPriority(this.level);
  final String level;
  @override
  Widget build(BuildContext context) {
    final color = _priorityColor(Theme.of(context).colorScheme, level);
    return Semantics(
      label: '$level priority',
      excludeSemantics: true,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          PhosphorIcon(
            _priorityIcons[level] ?? PhosphorIconsBold.flag,
            size: 17,
            color: color,
          ),
          const SizedBox(width: 6),
          Text(
            level,
            style: _homeText(
              14,
              color: Theme.of(context).colorScheme.onSurface,
            ),
          ),
        ],
      ),
    );
  }
}

class _Deadline extends StatelessWidget {
  const _Deadline(this.work, this.task);
  final _WorkspaceState work;
  final RowData task;

  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    final today = dateKey(now());
    final due = task['end'] as String;
    final late = task['status'] != 'Done' && due.compareTo(today) < 0;
    final date = DateFormat('d MMM').format(DateTime.parse(due));
    final items = task['checklist'] as List? ?? const [];
    final checked = items.where((i) => i['done'] == true).length;
    final level = task['priority'] as String;
    final accent = late ? c.error : c.primary;
    return Material(
      color: c.surface,
      borderRadius: BorderRadius.circular(20),
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: () => work.previewTask(task),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Row(
            children: [
              CircleAvatar(
                radius: 20,
                backgroundColor: accent.withValues(alpha: .1),
                child: PhosphorIcon(
                  PhosphorIconsDuotone.calendarCheck,
                  color: accent,
                  size: 22,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      task['title'],
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: _homeText(17),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      [
                        if (task['assignee'] != work.me['id'])
                          work.name(task['assignee']),
                        work.project(task['project']),
                        task['status'],
                      ].join(' · '),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: _homeText(13, color: c.onSurfaceVariant),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 12,
                      runSpacing: 4,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        Text(
                          due == today
                              ? 'Due today'
                              : '${late ? 'Overdue' : 'Due'} · $date',
                          style: _homeText(13, color: accent),
                        ),
                        if (items.isNotEmpty)
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const PhosphorIcon(
                                PhosphorIconsDuotone.listChecks,
                                size: 16,
                              ),
                              const SizedBox(width: 4),
                              Text(
                                '$checked/${items.length}',
                                style: _homeText(13),
                              ),
                            ],
                          ),
                        _TaskPriority(level),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              PhosphorIcon(
                PhosphorIconsBold.caretRight,
                color: c.onSurfaceVariant,
                size: 14,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Assignment extends StatefulWidget {
  const _Assignment(this.work, this.task, {this.board = false, super.key});
  final _WorkspaceState work;
  final RowData task;
  final bool board;
  @override
  State<_Assignment> createState() => _AssignmentState();
}

class _AssignmentState extends State<_Assignment> {
  double shift = 0;
  bool dragging = false;
  void slide(double value) {
    setState(() {
      dragging = false;
      shift = value;
    });
  }

  @override
  Widget build(BuildContext context) {
    final w = widget.work, t = widget.task, c = Theme.of(context).colorScheme;
    final people = <String>{
      t['assignee'],
      ...List<String>.from(t['collaborators']),
    };
    final log = t['status'] != 'Done' && people.contains(w.me['id']);
    final today = dateKey(now());
    final late = t['status'] != 'Done' && t['end'].compareTo(today) < 0;
    final due = DateTime.parse(t['end']);
    final dueLabel = t['end'] == today
        ? 'Due today'
        : '${late ? 'Overdue' : 'Due'} · ${DateFormat(due.year == now().year ? 'd MMM' : 'd MMM y').format(due)}';
    final items = t['checklist'] as List? ?? const [];
    final checked = items.where((item) => item['done'] == true).length;
    final tag = 'assignment-${t['id']}';
    void preview() {
      if (shift != 0) {
        slide(0);
        return;
      }
      if (!widget.board) {
        w.previewTask(t);
        return;
      }
      Navigator.push(context, workPage<void>(_TaskPreview(w, t, heroTag: tag)));
    }

    void discuss() {
      slide(0);
      w.discussion('tasks', t, w.canEditTask(t));
    }

    void record() {
      slide(0);
      w.add(task: t);
    }

    final card = Material(
      color: c.surface,
      borderRadius: BorderRadius.circular(24),
      elevation: 2,
      shadowColor: const Color(0x33141830),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: preview,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                spacing: 8,
                runSpacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  StatusTag(t['status']),
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      PhosphorIcon(
                        late
                            ? PhosphorIconsDuotone.warningCircle
                            : PhosphorIconsDuotone.calendarDots,
                        size: 17,
                        color: late ? c.error : c.onSurfaceVariant,
                      ),
                      const SizedBox(width: 6),
                      Flexible(
                        child: Text(
                          dueLabel,
                          style: _homeText(
                            13,
                            color: late ? c.error : c.onSurfaceVariant,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
              const SizedBox(height: 16),
              if (widget.board)
                Hero(
                  tag: tag,
                  child: Text(
                    t['title'],
                    style: _homeText(20, color: c.onSurface),
                  ),
                )
              else
                Text(t['title'], style: _homeText(20)),
              const SizedBox(height: 8),
              Row(
                children: [
                  SizedBox.square(dimension: 28, child: w.face(t['assignee'])),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      '${w.name(t['assignee'])}${people.length > 1 ? ' +${people.length - 1}' : ''} · ${w.project(t['project'])}',
                      style: _homeText(14, color: c.onSurfaceVariant),
                    ),
                  ),
                ],
              ),
              if ((t['description'] ?? '').isNotEmpty) ...[
                const SizedBox(height: 8),
                Text(
                  t['description'],
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(height: 1.45, color: c.onSurfaceVariant),
                ),
              ],
              if (items.isNotEmpty)
                ExpansionTile(
                  key: PageStorageKey('checklist-${t['id']}'),
                  tilePadding: EdgeInsets.zero,
                  shape: const Border(),
                  collapsedShape: const Border(),
                  expansionAnimationStyle: AnimationStyle(
                    duration: motion(context),
                    reverseDuration: motion(context),
                  ),
                  title: Row(
                    children: [
                      Expanded(
                        child: _Segments(
                          checked,
                          items.length,
                          accent: checked == items.length
                              ? _recoveryColor(c)
                              : c.primary,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Text(
                        '$checked/${items.length}',
                        style: times.copyWith(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                  children: [
                    for (final item in items)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: PhosphorIcon(
                          item['done']
                              ? PhosphorIconsFill.checkCircle
                              : PhosphorIconsDuotone.circle,
                          color: item['done']
                              ? _recoveryColor(c)
                              : c.onSurfaceVariant,
                        ),
                        title: Text(
                          item['label'],
                          style: TextStyle(
                            decoration: item['done']
                                ? TextDecoration.lineThrough
                                : null,
                          ),
                        ),
                        onTap: preview,
                      ),
                  ],
                ),
              if (items.isEmpty) const SizedBox(height: 8),
              const Divider(height: 8),
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 8,
                children: [
                  _TaskPriority(t['priority']),
                  Wrap(
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      if ((t['files'] ?? []).isNotEmpty)
                        IconButton(
                          tooltip: 'Files',
                          onPressed: preview,
                          icon: const PhosphorIcon(
                            PhosphorIconsDuotone.paperclip,
                            size: 20,
                          ),
                        ),
                      TextButton.icon(
                        onPressed: discuss,
                        icon: const PhosphorIcon(
                          PhosphorIconsDuotone.chatCircle,
                          size: 19,
                        ),
                        label: const Text('Discuss'),
                      ),
                      if (log)
                        TextButton.icon(
                          onPressed: record,
                          icon: const PhosphorIcon(
                            PhosphorIconsDuotone.notePencil,
                            size: 19,
                          ),
                          label: const Text('Log work'),
                        ),
                    ],
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: GestureDetector(
        onHorizontalDragUpdate: (d) => setState(() {
          dragging = true;
          shift = (shift + d.delta.dx).clamp(-104.0, log ? 104.0 : 0.0);
        }),
        onHorizontalDragCancel: () => slide(0),
        onHorizontalDragEnd: (d) {
          final v = shift + (d.primaryVelocity ?? 0) * .09;
          slide(
            v < -44
                ? -104
                : log && v > 44
                ? 104
                : 0,
          );
        },
        child: Stack(
          children: [
            if (shift != 0)
              Positioned.fill(
                child: Material(
                  color: shift < 0 ? _blue : const Color(0xff006657),
                  borderRadius: BorderRadius.circular(24),
                  clipBehavior: Clip.antiAlias,
                  child: Align(
                    alignment: shift < 0
                        ? Alignment.centerRight
                        : Alignment.centerLeft,
                    child: SizedBox(
                      width: 104,
                      child: TextButton(
                        style: TextButton.styleFrom(
                          foregroundColor: Colors.white,
                        ),
                        onPressed: shift < 0 ? discuss : record,
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            PhosphorIcon(
                              shift < 0
                                  ? PhosphorIconsDuotone.chatCircle
                                  : PhosphorIconsDuotone.notePencil,
                            ),
                            const SizedBox(height: 8),
                            Text(shift < 0 ? 'Discuss' : 'Log work'),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            TweenAnimationBuilder<double>(
              duration: dragging ? Duration.zero : motion(context),
              curve: Curves.easeOutCubic,
              tween: Tween(end: shift),
              builder: (_, v, child) =>
                  Transform.translate(offset: Offset(v, 0), child: child),
              child: card,
            ),
          ],
        ),
      ),
    );
  }
}

class _TaskPreview extends StatefulWidget {
  const _TaskPreview(this.work, this.task, {this.heroTag});
  final _WorkspaceState work;
  final RowData task;
  final String? heroTag;
  @override
  State<_TaskPreview> createState() => _TaskPreviewState();
}

class _TaskPreviewState extends State<_TaskPreview> {
  Future<void> teamLog() async {
    final people = <String>{
      task['assignee'],
      ...List<String>.from(task['collaborators']),
    };
    final chosen = people.toSet();
    var summary = task['title'] as String;
    var day = now(),
        start = now().subtract(const Duration(hours: 1)),
        end = now();
    var sending = false;
    final time = DateFormat('HH:mm');
    await workSheet<void>(
      context,
      'Log team activity',
      (_) => StatefulBuilder(
        builder: (c, update) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextFormField(
              initialValue: summary,
              maxLength: 150,
              decoration: const InputDecoration(labelText: 'Work summary'),
              onChanged: (v) => summary = v,
            ),
            for (final id in people)
              CheckboxListTile(
                title: Text(work.name(id)),
                value: chosen.contains(id),
                onChanged: sending
                    ? null
                    : (v) => update(() {
                        if (v == true) {
                          chosen.add(id);
                        } else {
                          chosen.remove(id);
                        }
                      }),
              ),
            Wrap(
              children: [
                for (final label in ['Date', 'Start', 'End'])
                  TextButton(
                    onPressed: sending
                        ? null
                        : () async {
                            final result = await pickMoment(
                              c,
                              label,
                              label == 'Date'
                                  ? day
                                  : label == 'Start'
                                  ? start
                                  : end,
                              time: label != 'Date',
                              latest: label == 'Date' ? now() : null,
                            );
                            if (result == null || !c.mounted) return;
                            update(() {
                              if (label == 'Date') {
                                day = result;
                              } else if (label == 'Start') {
                                start = result;
                              } else {
                                end = result;
                              }
                            });
                          },
                    child: Text(
                      '$label · ${label == 'Date' ? dateKey(day) : time.format(label == 'Start' ? start : end)}',
                    ),
                  ),
              ],
            ),
            FilledButton(
              onPressed: sending || chosen.isEmpty
                  ? null
                  : () async {
                      update(() => sending = true);
                      try {
                        await api(
                          'team-work',
                          method: 'POST',
                          body: {
                            'task': task['id'],
                            'version': task['version'],
                            'members': chosen.toList(),
                            'title': summary,
                            'date': dateKey(day),
                            'startTime': time.format(start),
                            'endTime': time.format(end),
                          },
                        );
                        if (c.mounted) Navigator.pop(c);
                        if (mounted) {
                          notify(
                            context,
                            'Sent for confirmation',
                            kind: Notice.success,
                          );
                        }
                      } catch (e) {
                        if (c.mounted) {
                          update(() => sending = false);
                          notify(c, message(e));
                        }
                      }
                    },
              child: const Text('Send for confirmation'),
            ),
          ],
        ),
      ),
    );
  }

  late final work = widget.work;
  late RowData task = widget.task;
  bool busy = false;
  String? error;

  @override
  void initState() {
    super.initState();
    work.snapshotTime.addListener(_onSnapshot);
  }

  void _onSnapshot() {
    final current = work.projectTasks
        .where((r) => r['id'] == task['id'])
        .firstOrNull;
    if (current == null || (current['version'] ?? 0) < (task['version'] ?? 0)) {
      return;
    }
    setState(() => task = current);
  }

  @override
  void dispose() {
    work.snapshotTime.removeListener(_onSnapshot);
    super.dispose();
  }

  Future<void> update(RowData changes) async {
    if (busy || !work.canEditTask(task)) return;
    final previous = task;
    var applied = false;
    setState(() {
      task = {...previous, ...changes};
      busy = true;
      error = null;
    });
    try {
      final ack = await api(
        'tasks/${task['id']}',
        method: 'PUT',
        live: true,
        body: {'version': previous['version'], ...changes},
      );
      final saved = {...previous, ...changes, 'version': ack['version']};
      applied = ack['id'] == previous['id'] && work.applyMoveDelta(ack);
      if (mounted && (saved['version'] ?? 0) >= (task['version'] ?? 0)) {
        setState(() => task = saved);
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          if (task['version'] == previous['version']) task = previous;
          error = message(e);
        });
      } else if (work.mounted) {
        notify(work.context, message(e), kind: Notice.error);
      }
    } finally {
      if (mounted) setState(() => busy = false);
      if (!applied && work.mounted) work.load(silent: true, workOnly: true);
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
    final status = StatusTag(task['status']);
    final full = widget.heroTag != null;
    final project = work.detailLine(
      PhosphorIconsDuotone.folderOpen,
      work.project(task['project']),
    );
    final edit = IconButton.filledTonal(
      style: IconButton.styleFrom(minimumSize: const Size.square(56)),
      tooltip: 'Edit task',
      onPressed: busy
          ? null
          : () {
              Navigator.pop(context);
              work.editTask(task);
            },
      icon: const PhosphorIcon(PhosphorIconsDuotone.notePencil),
    );
    final content = SingleChildScrollView(
      padding: full
          ? const EdgeInsets.fromLTRB(16, 8, 16, 24)
          : EdgeInsets.zero,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (full)
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      project,
                      const SizedBox(height: 8),
                      Hero(
                        tag: widget.heroTag!,
                        child: Text(
                          task['title'],
                          style: _homeText(26, color: colors.onSurface),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                const SizedBox(
                  width: 72,
                  height: 64,
                  child: _Orbi('orbi-survey'),
                ),
              ],
            )
          else
            project,
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
            decoration: BoxDecoration(
              color: full
                  ? colors.surface
                  : colors.primary.withValues(alpha: .06),
              borderRadius: BorderRadius.circular(24),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  spacing: 8,
                  runSpacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    if (editable)
                      Material(
                        color: colors.primary.withValues(alpha: .1),
                        borderRadius: BorderRadius.circular(24),
                        child: PopupMenuButton<String>(
                          tooltip: 'Task status',
                          enabled: !busy,
                          initialValue: task['status'],
                          itemBuilder: (_) => [
                            for (final s in _taskStates)
                              PopupMenuItem(value: s, child: StatusTag(s)),
                          ],
                          onSelected: (s) {
                            if (s != task['status']) {
                              update({'status': s});
                            }
                          },
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 15,
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Flexible(child: status),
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
                    _TaskPriority(task['priority']),
                  ],
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    for (final k in ['start', 'end']) ...[
                      if (k == 'end')
                        const Padding(
                          padding: EdgeInsets.symmetric(horizontal: 16),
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
                              style: _homeText(
                                13,
                                color: k == 'end' && overdue
                                    ? colors.error
                                    : colors.onSurfaceVariant,
                              ),
                            ),
                            const SizedBox(height: 4),
                            FittedBox(
                              fit: BoxFit.scaleDown,
                              child: Text(
                                DateFormat('d MMM y')
                                    .format(DateTime.parse(task[k])),
                                style: _homeText(
                                  17,
                                  color: k == 'end' && overdue
                                      ? colors.error
                                      : colors.onSurface,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
                const Divider(height: 24),
                Row(
                  children: [
                    work.face(task['assignee']),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(assignee, style: _homeText(16)),
                          Text(
                            collaborators.isEmpty
                                ? 'Assignee'
                                : 'With ${collaborators.join(', ')}',
                            style: _homeText(
                              13,
                              color: colors.onSurfaceVariant,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                if ((task['estimated'] ?? 0) > 0 ||
                    (task['spent'] ?? 0) > 0) ...[
                  const SizedBox(height: 12),
                  work.detailLine(
                    PhosphorIconsDuotone.clock,
                    '${task['spent'] ?? 0}h spent · ${task['estimated'] ?? 0}h estimated',
                  ),
                ],
              ],
            ),
          ),
          if ((task['description'] ?? '').isNotEmpty) ...[
            const SizedBox(height: 16),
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
            const SizedBox(height: 24),
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 8,
              children: [
                Text('Checklist', style: _homeText(20)),
                Text(
                  '$done of ${items.length} done',
                  style: times.copyWith(
                    color: colors.onSurfaceVariant,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            _Segments(
              done,
              items.length,
              accent: done == items.length
                  ? _recoveryColor(colors)
                  : colors.primary,
            ),
            const SizedBox(height: 8),
            for (final (i, item) in items.indexed)
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                checkboxShape: const CircleBorder(),
                activeColor: colors.primary,
                checkColor: colors.onPrimary,
                title: Text(
                  item['label'],
                  style: TextStyle(
                    color: item['done']
                        ? colors.onSurfaceVariant
                        : colors.onSurface,
                    decoration: item['done']
                        ? TextDecoration.lineThrough
                        : null,
                  ),
                ),
                value: item['done'],
                onChanged: !editable || busy
                    ? null
                    : (v) => update({
                        'checklist': [...items]..[i] = {...item, 'done': v},
                      }),
              ),
          ],
          for (final f in task['files'] ?? []) _Attachment(f),
          const SizedBox(height: 8),
        ],
      ),
    );
    final footer = Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (editable && task['status'] != 'Cancelled')
          TextButton(
            onPressed: busy ? null : teamLog,
            child: const Text('Log team activity'),
          ),
        if (error != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Text(error!, style: TextStyle(color: colors.error)),
          ),
        if (busy) const LinearProgressIndicator(minHeight: 2),
        Row(
          children: [
            IconButton.filledTonal(
              style: IconButton.styleFrom(minimumSize: const Size.square(56)),
              tooltip: 'Discussion & files',
              onPressed: busy
                  ? null
                  : () {
                      Navigator.pop(context);
                      work.discussion('tasks', task, editable);
                    },
              icon: const PhosphorIcon(PhosphorIconsDuotone.chatCircle),
            ),
            if (editable) ...[const SizedBox(width: 8), edit],
            const SizedBox(width: 8),
            Expanded(
              child: FilledButton.icon(
                style: FilledButton.styleFrom(minimumSize: const Size(48, 56)),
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
    if (!full) {
      return Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Flexible(child: content),
          const SizedBox(height: 8),
          footer,
        ],
      );
    }
    final sky = work.skyAt(_dockOrder.indexOf(2).toDouble());
    return Scaffold(
      appBar: AppBar(
        backgroundColor: sky.top,
        title: Text('Task details', style: _homeText(18)),
      ),
      body: _EditorBody(
        content: Stack(
          fit: StackFit.expand,
          children: [
            Positioned(
              left: 0,
              right: 0,
              top: 0,
              height: 184,
              child: CustomPaint(painter: sky),
            ),
            content,
          ],
        ),
        footer: footer,
      ),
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

class _TaskEditorState extends State<_TaskEditor> with WidgetsBindingObserver {
  late final work = widget.work, row = widget.task;
  String get _draftKey => draftKey('task', work.me['id'], row?['id'] ?? 'new');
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
    WidgetsBinding.instance.addObserver(this);
    initial = jsonEncode(fields);
    _restoreDraft();
  }

  Future<void> _restoreDraft() async {
    final raw = await readDraft(_draftKey);
    if (!mounted || raw == null) return;
    try {
      if (raw == initial || jsonEncode(fields) != initial) return;
      final data = recordDraft(context, row, raw);
      if (data == null) return;
      title.text = data['title'] ?? title.text;
      description.text = data['description'] ?? description.text;
      assignee = data['assignee'] ?? assignee;
      if (data.containsKey('project')) project = data['project'];
      status = data['status'] ?? status;
      priority = data['priority'] ?? priority;
      start = data['start'] ?? start;
      end = data['end'] ?? end;
      if (data['collaborators'] is List) {
        members = Set<String>.from(data['collaborators']);
      }
      if (data['checklist'] is List) {
        for (final (controller, _) in checklist) {
          controller.dispose();
        }
        checklist.clear();
        for (final item in data['checklist']) {
          checklist.add((
            TextEditingController(text: item['label'] ?? ''),
            item['done'] == true,
          ));
        }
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
      clearDraft(_draftKey);
      if (mounted) Navigator.pop(context, saved as RowData);
    } catch (e) {
      if (mounted) notify(context, message(e), kind: Notice.error);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget priorityPicker(ColorScheme c) {
    final levels = _priorityIcons.keys.toList();
    final selected = levels.indexOf(priority);
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: c.onSurface.withValues(alpha: .07),
        borderRadius: BorderRadius.circular(20),
      ),
      child: LayoutBuilder(
        builder: (context, bounds) {
          final columns =
              MediaQuery.textScalerOf(context).scale(14) * 21 > bounds.maxWidth
              ? 2
              : 4;
          return Stack(
            children: [
              if (selected >= 0)
                Positioned.fill(
                  child: AnimatedAlign(
                    duration: motion(context),
                    curve: Curves.easeOutCubic,
                    alignment: Alignment(
                      (selected % columns) * 2 / (columns - 1) - 1,
                      columns == 4
                          ? 0
                          : selected < 2
                          ? -1
                          : 1,
                    ),
                    child: FractionallySizedBox(
                      widthFactor: 1 / columns,
                      heightFactor: columns / levels.length,
                      child: Material(
                        color: c.surface,
                        elevation: 3,
                        shadowColor: const Color(0x55141426),
                        borderRadius: BorderRadius.circular(16),
                      ),
                    ),
                  ),
                ),
              Wrap(
                children: [
                  for (final label in levels)
                    SizedBox(
                      width: bounds.maxWidth / columns,
                      child: Semantics(
                        selected: label == priority,
                        inMutuallyExclusiveGroup: true,
                        child: TextButton(
                          style: TextButton.styleFrom(
                            animationDuration: motion(context),
                            foregroundColor: label == priority
                                ? _priorityColor(c, label)
                                : c.onSurfaceVariant,
                            padding: const EdgeInsets.symmetric(
                              horizontal: 4,
                              vertical: 12,
                            ),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(16),
                            ),
                          ),
                          onPressed: () {
                            if (label == priority) return;
                            HapticFeedback.selectionClick();
                            setState(() => priority = label);
                          },
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              AnimatedScale(
                                duration: motion(context),
                                curve: Curves.easeOutBack,
                                scale: label == priority ? 1.15 : 1,
                                child: PhosphorIcon(
                                  _priorityIcons[label]!,
                                  size: 20,
                                ),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                label,
                                style: _homeText(14).copyWith(
                                  fontWeight: label == priority
                                      ? FontWeight.w700
                                      : FontWeight.w500,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ],
          );
        },
      ),
    );
  }

  Widget date(bool first) {
    final current = DateTime.parse(first ? start : end);
    final label = first ? 'Start' : 'Due';
    return ListTile(
      contentPadding: EdgeInsets.zero,
      title: Row(
        children: [
          const PhosphorIcon(PhosphorIconsDuotone.calendarDots, size: 18),
          const SizedBox(width: 8),
          Expanded(child: Text(label, style: _homeText(14))),
        ],
      ),
      subtitle: FittedBox(
        alignment: Alignment.centerLeft,
        fit: BoxFit.scaleDown,
        child: Text(
          DateFormat('d MMM y').format(current),
          style: _homeText(18, color: Theme.of(context).colorScheme.onSurface),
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
    final c = Theme.of(context).colorScheme;
    final completed = checklist.where((i) => i.$2).length;
    return _Editor(
      title: row == null ? 'New task' : 'Edit task',
      onDiscard: () => clearDraft(_draftKey),
      footer: _EditorSave(
        row == null ? 'Create task' : 'Save changes',
        c.brightness == Brightness.light ? _ink : _blue,
        busy ? null : save,
        icon: const PhosphorIcon(PhosphorIconsDuotone.listChecks),
      ),
      busy: busy,
      dirty: () => jsonEncode(fields) != initial,
      children: [
        _WorkField(
          label: 'Task title',
          headline: true,
          hint: 'Task title',
          controller: title,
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
        const SizedBox(height: 8),
        Text('Priority', style: _homeText(14, color: c.onSurfaceVariant)),
        const SizedBox(height: 8),
        priorityPicker(c),
        const SizedBox(height: 24),
        Row(
          children: [
            Expanded(child: Text('Checklist', style: _homeText(20))),
            if (checklist.isNotEmpty)
              Text(
                '$completed / ${checklist.length}',
                style: times.copyWith(color: c.primary, fontSize: 16),
              ),
          ],
        ),
        const SizedBox(height: 8),
        if (checklist.isNotEmpty)
          _Segments(completed, checklist.length, accent: c.primary),
        for (final (i, (label, done)) in checklist.indexed)
          Row(
            key: ObjectKey(label),
            children: [
              Checkbox(
                semanticLabel: 'Item ${i + 1} done',
                value: done,
                onChanged: (v) => setState(() => checklist[i] = (label, v!)),
              ),
              Expanded(
                child: TextField(
                  controller: label,
                  style: TextStyle(
                    decoration: done ? TextDecoration.lineThrough : null,
                  ),
                  decoration: InputDecoration(
                    hintText: 'Item ${i + 1}',
                    filled: false,
                    contentPadding: EdgeInsets.zero,
                    enabledBorder: InputBorder.none,
                    focusedBorder: const UnderlineInputBorder(),
                  ),
                ),
              ),
              IconButton(
                tooltip: 'Remove item',
                onPressed: () =>
                    setState(() => checklist.removeAt(i).$1.dispose()),
                icon: const PhosphorIcon(PhosphorIconsBold.x, size: 16),
              ),
            ],
          ),
        if (checklist.length < 80)
          TextButton.icon(
            style: TextButton.styleFrom(
              alignment: Alignment.centerLeft,
              padding: EdgeInsets.zero,
            ),
            onPressed: () =>
                setState(() => checklist.add((TextEditingController(), false))),
            icon: const PhosphorIcon(PhosphorIconsBold.plus, size: 18),
            label: const Text('Add item'),
          ),
        const Divider(height: 24),
        Row(
          children: [
            Expanded(child: date(true)),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Icon(
                Icons.arrow_forward_rounded,
                size: 18,
                color: c.onSurfaceVariant,
              ),
            ),
            Expanded(child: date(false)),
          ],
        ),
        const Divider(height: 24),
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
          face: work.face,
          onPick: (v) => setState(() {
            assignee = v!;
            members.remove(v);
          }),
        ),
        _PeopleField(
          title: 'Collaborators',
          people: {...people}..remove(assignee),
          face: work.face,
          value: members,
          onChanged: (v) => setState(() => members = v),
        ),
        const SizedBox(height: 24),
        _WorkField(
          label: 'Description',
          hint: 'Context, links and acceptance criteria',
          controller: description,
          lines: 4,
        ),
      ],
    );
  }
}
