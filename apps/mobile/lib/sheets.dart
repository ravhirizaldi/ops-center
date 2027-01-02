part of 'main.dart';

class _PageDepth extends StatelessWidget {
  const _PageDepth({required this.child, this.enabled = true});
  final Widget child;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    // Follow page transitions only. A popup also makes the route non-current.
    final transition = enabled && !MediaQuery.disableAnimationsOf(context)
        ? ModalRoute.of(context)?.secondaryAnimation
        : null;
    return ColoredBox(
      color: Colors.black,
      child: ScaleTransition(
        scale:
            transition?.drive(
              Tween(
                begin: 1.0,
                end: .97,
              ).chain(CurveTween(curve: Curves.easeOutCubic)),
            ) ??
            const AlwaysStoppedAnimation(1.0),
        child: child,
      ),
    );
  }
}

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
  WidgetBuilder content, {
  bool scrollable = true,
  PhosphorDuotoneIconData? icon,
  WidgetBuilder? action,
  WidgetBuilder? footer,
}) {
  final colors = Theme.of(context).colorScheme;
  const contentPadding = EdgeInsets.fromLTRB(16, 0, 16, 16);
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: Colors.transparent,
    elevation: 0,
    barrierColor: const Color(0x80101a30),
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
          color: colors.surface,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(32)),
          clipBehavior: Clip.antiAlias,
          child: SafeArea(
            top: false,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  margin: const EdgeInsets.only(top: 8),
                  width: 36,
                  height: 4,
                  decoration: BoxDecoration(
                    color: colors.onSurfaceVariant.withValues(alpha: .3),
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(24, 8, 12, 8),
                  child: Row(
                    children: [
                      if (icon != null) ...[
                        PhosphorIcon(icon, color: colors.primary, size: 24),
                        const SizedBox(width: 12),
                      ],
                      Expanded(
                        child: Semantics(
                          header: true,
                          child: Text(
                            title,
                            maxLines: 3,
                            overflow: TextOverflow.ellipsis,
                            style: _homeText(23),
                          ),
                        ),
                      ),
                      if (action != null) action(c),
                      IconButton(
                        tooltip: 'Close',
                        icon: const Icon(Icons.close_rounded, size: 22),
                        onPressed: () => Navigator.maybePop(c),
                      ),
                    ],
                  ),
                ),
                Flexible(
                  child: scrollable
                      ? SingleChildScrollView(
                          padding: contentPadding,
                          child: content(c),
                        )
                      : Padding(padding: contentPadding, child: content(c)),
                ),
                if (footer != null)
                  Padding(padding: contentPadding, child: footer(c)),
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
    this.leading,
  });
  final String label;
  final PhosphorDuotoneIconData icon;
  final VoidCallback onTap;
  final bool selected;
  final bool choice;
  final Widget? leading;
  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Semantics(
      button: true,
      selected: selected,
      child: InkWell(
        borderRadius: BorderRadius.circular(15),
        onTap: onTap,
        child: AnimatedContainer(
          duration: motion(context),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(15),
            color: selected ? colors.primary.withValues(alpha: .1) : null,
          ),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
          child: Row(
            children: [
              if (!choice || leading != null) ...[
                leading ?? PhosphorIcon(icon, color: colors.primary, size: 23),
                const SizedBox(width: 16),
              ],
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
                  PhosphorIconsBold.check,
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
    required this.face,
    required this.value,
    required this.onChanged,
  });
  final String title;
  final Map<String, String> people;
  final Widget Function(String) face;
  final Set<String> value;
  final ValueChanged<Set<String>> onChanged;

  Future<void> pick(BuildContext context) async {
    FocusScope.of(context).unfocus();
    final selected = {...value};
    var query = '';
    final result = await workSheet<Set<String>>(
      context,
      title,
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
                child: ListView.separated(
                  shrinkWrap: true,
                  padding: EdgeInsets.zero,
                  keyboardDismissBehavior:
                      ScrollViewKeyboardDismissBehavior.onDrag,
                  itemCount: matches.isEmpty ? 1 : matches.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 8),
                  itemBuilder: (_, i) {
                    if (matches.isEmpty) {
                      return Text(
                        people.isEmpty
                            ? 'No other people available'
                            : 'No matching names',
                      );
                    }
                    final person = matches[i];
                    final checked = selected.contains(person.key);
                    return CheckboxListTile(
                      key: ValueKey(person.key),
                      contentPadding: const EdgeInsets.only(left: 16, right: 8),
                      secondary: AnimatedScale(
                        duration: motion(context),
                        scale: checked ? 1.12 : 1,
                        curve: Curves.easeOutBack,
                        child: face(person.key),
                      ),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(16),
                      ),
                      selected: checked,
                      selectedTileColor: Theme.of(context).colorScheme.primary
                          .withValues(alpha: .08),
                      checkboxShape: const CircleBorder(),
                      title: Text(person.value),
                      value: checked,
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
      icon: PhosphorIconsDuotone.usersThree,
    );
    if (context.mounted && result != null) onChanged(result);
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      _PickerRow(
        title: title,
        icon: PhosphorIconsDuotone.usersThree,
        selection: value.isEmpty ? 'Select people' : '${value.length} selected',
        onTap: () => pick(context),
      ),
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
    required this.title,
    required this.footer,
    required this.busy,
    required this.dirty,
    required this.children,
    this.draft,
    this.onDiscard,
  });
  final Widget footer;
  final String title;
  final VoidCallback? draft;
  final VoidCallback? onDiscard;
  final bool busy;
  final bool Function() dirty;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    final canvas = c.brightness == Brightness.dark ? Colors.black : c.surface;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (popped, _) async {
        if (popped || busy) return;
        if (dirty()) {
          final leave = await showDialog<bool>(
            context: context,
            animationStyle: MediaQuery.disableAnimationsOf(context)
                ? AnimationStyle.noAnimation
                : null,
            builder: (context) => AlertDialog(
              scrollable: true,
              title: Row(
                children: [
                  PhosphorIcon(
                    PhosphorIconsDuotone.warningCircle,
                    color: c.error,
                    size: 28,
                  ),
                  const SizedBox(width: 12),
                  const Expanded(child: Text('Discard changes?')),
                ],
              ),
              content: const Text('You’ll lose the changes you haven’t saved.'),
              actions: [
                TextButton(
                  onPressed: () => Navigator.pop(context, false),
                  child: const Text('Keep editing'),
                ),
                FilledButton(
                  style: FilledButton.styleFrom(
                    backgroundColor: c.error,
                    foregroundColor: c.onError,
                    minimumSize: const Size(48, 48),
                    textStyle: _homeText(15),
                  ),
                  onPressed: () => Navigator.pop(context, true),
                  child: const Text('Discard changes'),
                ),
              ],
            ),
          );
          if (leave != true) return;
        }
        onDiscard?.call();
        if (context.mounted) Navigator.pop(context);
      },
      child: _PageDepth(
        child: Scaffold(
          backgroundColor: canvas,
          appBar: AppBar(
            backgroundColor: canvas,
            titleTextStyle: _homeText(
              18,
              color: Theme.of(context).colorScheme.onSurface,
            ),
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
          body: SafeArea(
            top: false,
            bottom: false,
            child: _EditorBody(
              footer: footer,
              content: AbsorbPointer(
                absorbing: busy,
                child: SingleChildScrollView(
                  keyboardDismissBehavior:
                      ScrollViewKeyboardDismissBehavior.onDrag,
                  padding: const EdgeInsets.fromLTRB(24, 8, 24, 32),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: children,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _EditorBody extends StatefulWidget {
  const _EditorBody({required this.content, required this.footer});
  final Widget content, footer;

  @override
  State<_EditorBody> createState() => _EditorBodyState();
}

class _EditorBodyState extends State<_EditorBody> {
  bool raised = false;

  bool onScroll(Notification notification) {
    final metrics = switch (notification) {
      ScrollUpdateNotification(depth: 0, :final metrics) ||
      ScrollMetricsNotification(depth: 0, :final metrics) => metrics,
      _ => null,
    };
    if (metrics == null || metrics.axis != Axis.vertical) return false;
    final more = metrics.extentAfter > 1;
    if (raised != more) setState(() => raised = more);
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: NotificationListener<Notification>(
            onNotification: onScroll,
            child: widget.content,
          ),
        ),
        AnimatedContainer(
          duration: motion(context),
          decoration: BoxDecoration(
            color: raised || c.brightness == Brightness.light
                ? c.surface
                : Colors.black,
            boxShadow: [
              if (raised)
                BoxShadow(
                  color: c.brightness == Brightness.light
                      ? const Color(0x1f143161)
                      : Colors.black54,
                  offset: const Offset(0, -4),
                  blurRadius: 16,
                ),
            ],
          ),
          child: SafeArea(
            top: false,
            minimum: const EdgeInsets.fromLTRB(16, 8, 16, 8),
            child: widget.footer,
          ),
        ),
      ],
    );
  }
}

class _EditorSave extends StatelessWidget {
  const _EditorSave(this.action, this.color, this.save, {required this.icon});
  final String action;
  final Color color;
  final VoidCallback? save;
  final Widget icon;

  @override
  Widget build(BuildContext context) => FilledButton(
    style: FilledButton.styleFrom(
      minimumSize: const Size(48, 56),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      backgroundColor: color,
      foregroundColor: Colors.white,
      textStyle: _homeText(16).copyWith(fontWeight: FontWeight.w600),
    ),
    onPressed: save,
    child: save == null
        ? SizedBox.square(
            dimension: 22,
            child: CircularProgressIndicator(
              semanticsLabel: action,
              strokeWidth: 2,
            ),
          )
        : Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Flexible(child: Text(action, textAlign: TextAlign.center)),
              const SizedBox(width: 8),
              icon,
            ],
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
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              ExcludeSemantics(
                child: Switch(
                  value: value,
                  onChanged: onChanged,
                  thumbIcon: WidgetStatePropertyAll(
                    value ? const Icon(Icons.check_rounded) : null,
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
    this.headline = false,
  });
  final String label, hint;
  final TextEditingController controller;
  final int lines;
  final bool enabled, urls, headline;
  final FocusNode? focusNode;
  final String? error;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    final border = OutlineInputBorder(
      borderRadius: BorderRadius.circular(12),
      borderSide: BorderSide.none,
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!headline) ...[
          Text(label, style: _homeText(14)),
          const SizedBox(height: 8),
        ],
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
            style: headline
                ? _homeText(26)
                : const TextStyle(fontSize: 16, height: 1.4, letterSpacing: 0),
            decoration: InputDecoration(
              filled: !headline,
              fillColor: c.onSurface.withValues(
                alpha: c.brightness == Brightness.dark ? .09 : .045,
              ),
              contentPadding: headline
                  ? const EdgeInsets.symmetric(vertical: 12)
                  : const EdgeInsets.all(14),
              enabledBorder: headline ? InputBorder.none : border,
              focusedBorder: headline
                  ? InputBorder.none
                  : border.copyWith(
                      borderSide: BorderSide(color: c.primary, width: 1.5),
                    ),
              disabledBorder: border,
              hintStyle: headline
                  ? _homeText(26, color: c.onSurfaceVariant)
                  : null,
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
    this.face,
  });
  final String title;
  final PhosphorDuotoneIconData icon;
  final String? value;
  final Map<String?, String> choices;
  final ValueChanged<String?> onPick;
  final Widget Function(String)? face;
  @override
  Widget build(BuildContext context) => _PickerRow(
    title: title,
    icon: icon,
    avatar: value == null ? null : face?.call(value!),
    selection: choices[value] ?? 'Select ${title.toLowerCase()}',
    onTap: () async {
      FocusScope.of(context).unfocus();
      var query = '';
      final choice = await workSheet<MapEntry<String?, String>>(
        context,
        title,
        (c) {
          return StatefulBuilder(
            builder: (context, set) {
              final filtered = choices.entries
                  .where((e) => e.value.toLowerCase().contains(query))
                  .toList();
              return Column(
                mainAxisSize: MainAxisSize.min,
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
                  Flexible(
                    child: filtered.isEmpty
                        ? const Padding(
                            padding: EdgeInsets.all(16),
                            child: Text(
                              'No matches',
                              textAlign: TextAlign.center,
                            ),
                          )
                        : ListView.builder(
                            padding: EdgeInsets.zero,
                            keyboardDismissBehavior:
                                ScrollViewKeyboardDismissBehavior.onDrag,
                            shrinkWrap: true,
                            itemCount: filtered.length,
                            itemBuilder: (_, i) {
                              final entry = filtered[i];
                              return SheetOption(
                                entry.value,
                                icon,
                                () => Navigator.pop(c, entry),
                                leading: entry.key == null
                                    ? null
                                    : face?.call(entry.key!),
                                selected: value == entry.key,
                                choice: true,
                              );
                            },
                          ),
                  ),
                ],
              );
            },
          );
        },
        scrollable: false,
        icon: icon,
      );
      if (context.mounted && choice != null && value != choice.key) {
        onPick(choice.key);
      }
    },
  );
}

class _PickerRow extends StatelessWidget {
  const _PickerRow({
    required this.title,
    required this.icon,
    required this.selection,
    required this.onTap,
    this.avatar,
  });
  final String title, selection;
  final PhosphorDuotoneIconData icon;
  final Widget? avatar;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    child: InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: onTap,
      child: Container(
        constraints: const BoxConstraints(minHeight: 56),
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Row(
          children: [
            SizedBox.square(
              dimension: 24,
              child: Center(
                child:
                    avatar ??
                    PhosphorIcon(
                      icon,
                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                      size: 20,
                    ),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              flex: 4,
              child: Text(
                title,
                style: _homeText(
                  14,
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              flex: 6,
              child: AnimatedSwitcher(
                layoutBuilder: (current, previous) => Stack(
                  alignment: Alignment.centerRight,
                  children: [...previous, ?current],
                ),
                duration: motion(context),
                child: Text(
                  selection,
                  key: ValueKey(selection),
                  textAlign: TextAlign.end,
                  style: _homeText(15),
                ),
              ),
            ),
            const SizedBox(width: 8),
            const PhosphorIcon(PhosphorIconsBold.caretDown, size: 13),
          ],
        ),
      ),
    ),
  );
}
