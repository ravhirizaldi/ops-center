part of 'main.dart';

PageRoute<T> workPage<T>(Widget child) => PageRouteBuilder<T>(
  transitionDuration: const Duration(milliseconds: 320),
  reverseTransitionDuration: const Duration(milliseconds: 240),
  pageBuilder: (_, _, _) => child,
  transitionsBuilder: (context, animation, _, page) {
    if (MediaQuery.disableAnimationsOf(context)) return page;
    final t = animation.drive(CurveTween(curve: Curves.easeOutCubic));
    return FadeTransition(
      opacity: t,
      child: SlideTransition(
        position: Tween(
          begin: const Offset(.11, 0),
          end: Offset.zero,
        ).animate(t),
        child: page,
      ),
    );
  },
);

Future<T?> workSheet<T>(
  BuildContext context,
  String title,
  PhosphorDuotoneIconData icon,
  WidgetBuilder content, {
  bool scrollable = true,
}) {
  final colors = Theme.of(context).colorScheme;
  const contentPadding = EdgeInsets.fromLTRB(16, 0, 16, 24);
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: Colors.transparent,
    elevation: 0,
    barrierColor: _ink.withValues(alpha: .52),
    sheetAnimationStyle: MediaQuery.disableAnimationsOf(context)
        ? AnimationStyle.noAnimation
        : const AnimationStyle(
            duration: Duration(milliseconds: 310),
            reverseDuration: Duration(milliseconds: 205),
          ),
    builder: (c) => SafeArea(
      top: false,
      bottom: false,
      child: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(c).bottom),
        child: Material(
          color: Theme.of(c).scaffoldBackgroundColor,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(32)),
          clipBehavior: Clip.antiAlias,
          child: SafeArea(
            top: false,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                _LightField(
                  _lilac,
                  child: Column(
                    children: [
                      Container(
                        margin: const EdgeInsets.only(top: 8),
                        width: 40,
                        height: 4,
                        decoration: BoxDecoration(
                          color: colors.onSurfaceVariant.withValues(alpha: .3),
                          borderRadius: BorderRadius.circular(4),
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
                        child: Row(
                          children: [
                            _Glass(
                              radius: BorderRadius.circular(16),
                              child: SizedBox.square(
                                dimension: 48,
                                child: PhosphorIcon(
                                  icon,
                                  color: colors.primary,
                                  size: 24,
                                ),
                              ),
                            ),
                            const SizedBox(width: 16),
                            Expanded(
                              child: Text(
                                title,
                                maxLines: 3,
                                overflow: TextOverflow.ellipsis,
                                style: _display(24),
                              ),
                            ),
                            IconButton(
                              tooltip: 'Close',
                              icon: Container(
                                padding: const EdgeInsets.all(8),
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: colors.onSurface.withValues(
                                    alpha: .07,
                                  ),
                                ),
                                child: const PhosphorIcon(
                                  PhosphorIconsBold.x,
                                  size: 16,
                                ),
                              ),
                              onPressed: () => Navigator.pop(c),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                Flexible(
                  child: scrollable
                      ? SingleChildScrollView(
                          padding: contentPadding,
                          child: content(c),
                        )
                      : Padding(padding: contentPadding, child: content(c)),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

class SheetOption extends StatelessWidget {
  const SheetOption(
    this.label,
    this.icon,
    this.onTap, {
    super.key,
    this.selected = false,
    this.choice = false,
  });
  final String label;
  final PhosphorDuotoneIconData icon;
  final VoidCallback onTap;
  final bool selected;
  final bool choice;
  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Semantics(
      button: true,
      selected: selected,
      child: InkWell(
        borderRadius: BorderRadius.circular(15),
        onTap: onTap,
        child: Container(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(15),
            color: selected ? colors.primary.withValues(alpha: .1) : null,
          ),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
          child: Row(
            children: [
              PhosphorIcon(icon, color: colors.primary, size: 23),
              const SizedBox(width: 16),
              Expanded(
                child: Text(
                  label,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),
              if (selected)
                PhosphorIcon(
                  PhosphorIconsFill.checkCircle,
                  color: colors.primary,
                  size: 22,
                )
              else if (!choice)
                PhosphorIcon(
                  PhosphorIconsBold.caretRight,
                  size: 15,
                  color: colors.onSurfaceVariant,
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PeopleField extends StatelessWidget {
  const _PeopleField({
    required this.title,
    required this.people,
    required this.value,
    required this.onChanged,
  });
  final String title;
  final Map<String, String> people;
  final Set<String> value;
  final ValueChanged<Set<String>> onChanged;

  Future<void> pick(BuildContext context) async {
    FocusScope.of(context).unfocus();
    final selected = {...value};
    var query = '';
    final result = await workSheet<Set<String>>(
      context,
      title,
      PhosphorIconsDuotone.usersThree,
      (c) => StatefulBuilder(
        builder: (context, update) {
          final matches = people.entries
              .where((p) => p.value.toLowerCase().contains(query))
              .toList();
          return Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(
                decoration: const InputDecoration(
                  hintText: 'Search by name',
                  prefixIcon: PhosphorIcon(
                    PhosphorIconsBold.magnifyingGlass,
                    size: 18,
                  ),
                ),
                onChanged: (text) =>
                    update(() => query = text.trim().toLowerCase()),
              ),
              const SizedBox(height: 8),
              Flexible(
                child: ListView.builder(
                  shrinkWrap: true,
                  padding: EdgeInsets.zero,
                  keyboardDismissBehavior:
                      ScrollViewKeyboardDismissBehavior.onDrag,
                  itemCount: matches.isEmpty ? 1 : matches.length,
                  itemBuilder: (_, i) {
                    if (matches.isEmpty) {
                      return Text(
                        people.isEmpty
                            ? 'No other people available'
                            : 'No matching names',
                      );
                    }
                    final person = matches[i];
                    return CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(person.value),
                      value: selected.contains(person.key),
                      onChanged: (checked) => update(() {
                        if (checked == true) {
                          selected.add(person.key);
                        } else {
                          selected.remove(person.key);
                        }
                      }),
                    );
                  },
                ),
              ),
              const SizedBox(height: 8),
              FilledButton(
                onPressed: () => Navigator.pop(c, selected),
                child: Text('Done (${selected.length})'),
              ),
            ],
          );
        },
      ),
      scrollable: false,
    );
    if (context.mounted && result != null) onChanged(result);
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      SheetOption(title, PhosphorIconsDuotone.usersThree, () => pick(context)),
      if (value.isNotEmpty)
        Wrap(
          spacing: 8,
          children: [
            for (final id in value)
              InputChip(
                label: Text(people[id] ?? 'Unavailable'),
                onDeleted: () => onChanged({...value}..remove(id)),
              ),
          ],
        ),
    ],
  );
}

const _taskStates = [
  'Backlog',
  'To Do',
  'In Progress',
  'In Review',
  'Blocked',
  'Done',
];

class _Editor extends StatelessWidget {
  const _Editor({
    required this.tint,
    required this.title,
    required this.action,
    required this.save,
    required this.busy,
    required this.dirty,
    required this.children,
    this.draft,
  });
  final Color tint;
  final String title, action;
  final VoidCallback save;
  final VoidCallback? draft;
  final bool busy;
  final bool Function() dirty;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: false,
    onPopInvokedWithResult: (popped, _) async {
      if (popped || busy) return;
      if (dirty()) {
        final leave = await workSheet<bool>(
          context,
          'Discard changes?',
          PhosphorIconsDuotone.notePencil,
          (c) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              FilledButton(
                onPressed: () => Navigator.pop(c, false),
                child: const Text('Keep editing'),
              ),
              TextButton(
                onPressed: () => Navigator.pop(c, true),
                child: const Text('Discard changes'),
              ),
            ],
          ),
        );
        if (leave != true) return;
      }
      if (context.mounted) Navigator.pop(context);
    },
    child: Scaffold(
      appBar: AppBar(
        flexibleSpace: _LightField(tint),
        titleSpacing: 0,
        title: FittedBox(fit: BoxFit.scaleDown, child: Text(title)),
        actions: [
          if (draft != null)
            TextButton.icon(
              onPressed: busy ? null : draft,
              icon: const PhosphorIcon(
                PhosphorIconsDuotone.floppyDisk,
                size: 19,
              ),
              label: const Text('Save draft'),
            ),
        ],
      ),
      bottomNavigationBar: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
          child: FilledButton.icon(
            iconAlignment: IconAlignment.end,
            onPressed: busy ? null : save,
            icon: busy
                ? const SizedBox.square(
                    dimension: 20,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const PhosphorIcon(PhosphorIconsDuotone.checkCircle),
            label: Text(action),
          ),
        ),
      ),
      body: SafeArea(
        bottom: false,
        child: AbsorbPointer(
          absorbing: busy,
          child: SingleChildScrollView(
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: children,
            ),
          ),
        ),
      ),
    ),
  );
}

Map<String, String> _choices(Iterable<String> values) => {
  for (final v in values) v: v,
};
List<String> _links(String text) =>
    text.split(RegExp(r'\s+')).where((v) => v.isNotEmpty).toSet().toList();

class _Toggle extends StatelessWidget {
  const _Toggle(this.label, this.value, this.onChanged);
  final String label;
  final bool value;
  final ValueChanged<bool> onChanged;
  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Semantics(
      toggled: value,
      child: InkWell(
        onTap: () => onChanged(!value),
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  label,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              PhosphorIcon(
                value
                    ? PhosphorIconsFill.toggleRight
                    : PhosphorIconsDuotone.toggleLeft,
                size: 38,
                color: value ? colors.primary : colors.onSurfaceVariant,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ProjectFields extends StatelessWidget {
  const _ProjectFields({
    required this.projects,
    required this.tasks,
    required this.project,
    required this.task,
    required this.onProject,
    required this.onTask,
    this.visit = false,
  });
  final List<RowData> projects, tasks;
  final String? project, task;
  final bool visit;
  final ValueChanged<String?> onProject, onTask;
  @override
  Widget build(BuildContext context) => Column(
    children: [
      PickField(
        title: 'Project',
        icon: PhosphorIconsDuotone.folderOpen,
        value: project,
        choices: {
          if (!visit) null: 'General',
          for (final p in projects)
            if (!p['archived'] && (!visit || (p['client'] ?? '').isNotEmpty))
              p['id']: [
                if ((p['client'] ?? '').isNotEmpty) p['client'],
                p['name'],
              ].join(' · '),
        },
        onPick: onProject,
      ),
      if (project != null || task != null)
        PickField(
          title: 'Related task',
          icon: PhosphorIconsDuotone.listChecks,
          value: task,
          choices: {
            null: 'No linked task',
            for (final t in tasks)
              if (t['project'] == project) t['id']: t['title'],
          },
          onPick: onTask,
        ),
    ],
  );
}

class _WorkField extends StatelessWidget {
  const _WorkField({
    required this.label,
    required this.hint,
    required this.controller,
    this.lines = 1,
    this.enabled = true,
    this.focusNode,
    this.error,
    this.onChanged,
    this.urls = false,
  });
  final String label, hint;
  final TextEditingController controller;
  final int lines;
  final bool enabled, urls;
  final FocusNode? focusNode;
  final String? error;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ExcludeSemantics(child: Text(label, style: _display(18))),
        const SizedBox(height: 8),
        Semantics(
          label: label,
          child: TextField(
            controller: controller,
            focusNode: focusNode,
            enabled: enabled,
            onChanged: onChanged,
            autocorrect: !urls,
            textCapitalization: urls
                ? TextCapitalization.none
                : TextCapitalization.sentences,
            textInputAction: lines == 1
                ? TextInputAction.next
                : TextInputAction.newline,
            minLines: lines,
            maxLines: lines == 1 ? 1 : 8,
            style: const TextStyle(fontSize: 16, height: 1.4, letterSpacing: 0),
            decoration: InputDecoration(
              fillColor: Color.alphaBlend(
                theme.colorScheme.primary.withValues(alpha: .035),
                theme.colorScheme.surface,
              ),
              hintText: hint,
              hintMaxLines: lines,
              errorText: error,
            ),
          ),
        ),
      ],
    );
  }
}

class PickField extends StatelessWidget {
  const PickField({
    super.key,
    required this.title,
    required this.icon,
    required this.value,
    required this.choices,
    required this.onPick,
  });
  final String title;
  final PhosphorDuotoneIconData icon;
  final String? value;
  final Map<String?, String> choices;
  final ValueChanged<String?> onPick;
  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    child: InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: () async {
        FocusScope.of(context).unfocus();
        final choice = await workSheet<MapEntry<String?, String>>(
          context,
          title,
          icon,
          (c) {
            var query = '';
            return StatefulBuilder(
              builder: (context, set) {
                final filtered = choices.entries.where(
                  (e) => e.value.toLowerCase().contains(query),
                );
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (choices.length > 7) ...[
                      TextField(
                        textInputAction: TextInputAction.search,
                        decoration: InputDecoration(
                          hintText: switch (title) {
                            'Category' => 'Search categories',
                            'Project' => 'Search projects',
                            _ => 'Search options',
                          },
                          prefixIcon: const PhosphorIcon(
                            PhosphorIconsBold.magnifyingGlass,
                            size: 19,
                          ),
                        ),
                        onChanged: (s) =>
                            set(() => query = s.trim().toLowerCase()),
                      ),
                      const SizedBox(height: 8),
                    ],
                    if (filtered.isEmpty)
                      const Padding(
                        padding: EdgeInsets.all(16),
                        child: Text('No matches', textAlign: TextAlign.center),
                      ),
                    for (final entry in filtered)
                      SheetOption(
                        entry.value,
                        icon,
                        () => Navigator.pop(c, entry),
                        selected: value == entry.key,
                        choice: true,
                      ),
                  ],
                );
              },
            );
          },
        );
        if (context.mounted && choice != null && value != choice.key) {
          onPick(choice.key);
        }
      },
      child: Container(
        decoration: BoxDecoration(
          border: Border(
            bottom: BorderSide(color: Theme.of(context).dividerColor),
          ),
        ),
        padding: const EdgeInsets.symmetric(vertical: 16),
        child: Row(
          children: [
            PhosphorIcon(
              icon,
              color: Theme.of(context).colorScheme.onSurfaceVariant,
              size: 22,
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: TextStyle(
                      fontSize: 12,
                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 2),
                  AnimatedSwitcher(
                    duration: motion(context),
                    child: Text(
                      choices[value] ?? 'Select ${title.toLowerCase()}',
                      key: ValueKey(value),
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const PhosphorIcon(PhosphorIconsBold.caretDown, size: 16),
          ],
        ),
      ),
    ),
  );
}

Future<DateTime?> pickMoment(
  BuildContext context,
  String title,
  DateTime initial, {
  DateTime? latest,
  bool time = false,
}) {
  var selected = initial;
  final theme = Theme.of(context);
  return workSheet<DateTime>(
    context,
    title,
    time ? PhosphorIconsDuotone.clock : PhosphorIconsDuotone.calendarDots,
    (c) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SizedBox(
          height: 210,
          child: CupertinoTheme(
            data: CupertinoThemeData(
              brightness: theme.brightness,
              textTheme: CupertinoTextThemeData(
                dateTimePickerTextStyle: times.copyWith(
                  fontFamily: 'Inter',
                  fontSize: 18,
                  color: theme.colorScheme.onSurface,
                ),
              ),
            ),
            child: CupertinoDatePicker(
              mode: time
                  ? CupertinoDatePickerMode.time
                  : CupertinoDatePickerMode.date,
              use24hFormat: true,
              initialDateTime: initial,
              maximumDate: latest,
              minimumYear: 1,
              maximumYear: 9999,
              itemExtent: 42,
              onDateTimeChanged: (d) => selected = d,
            ),
          ),
        ),
        const SizedBox(height: 16),
        FilledButton(
          onPressed: () => Navigator.pop(c, selected),
          child: const Text('Done'),
        ),
      ],
    ),
  );
}
