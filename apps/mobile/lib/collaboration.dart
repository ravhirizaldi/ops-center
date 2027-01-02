part of 'main.dart';

class _Attachment extends StatelessWidget {
  const _Attachment(this.file);
  final RowData file;
  Future<void> save(BuildContext context) async {
    try {
      final saved = await native.invokeMethod<bool>('saveDocument', {
        'id': file['id'],
        'name': file['name'],
        'mime': file['mime'],
      });
      if (saved == true && context.mounted) {
        notify(context, 'File saved', kind: Notice.success);
      }
    } catch (e) {
      if (context.mounted) notify(context, message(e), kind: Notice.error);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    final image = file['mime'].startsWith('image/');
    return ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      leading: Container(
        width: 40,
        height: 40,
        decoration: BoxDecoration(
          color: c.primary.withValues(alpha: .1),
          borderRadius: BorderRadius.circular(12),
        ),
        child: PhosphorIcon(
          image ? PhosphorIconsDuotone.image : PhosphorIconsDuotone.fileText,
          color: c.primary,
          size: 21,
        ),
      ),
      title: Text(
        file['name'],
        maxLines: 2,
        overflow: TextOverflow.ellipsis,
        style: _homeText(15),
      ),
      subtitle: file['size'] == null
          ? null
          : Text(
              '${(file['size'] / 1024).ceil()} KB',
              style: _homeText(12, color: c.onSurfaceVariant),
            ),
      trailing: IconButton(
        tooltip: 'Save file',
        color: c.primary,
        icon: const PhosphorIcon(PhosphorIconsDuotone.downloadSimple),
        onPressed: () => save(context),
      ),
      onTap: () async {
        if (!image) return save(context);
        final bytes = native.invokeMethod<Uint8List>('image', {
          'id': file['id'],
        });
        await Navigator.push(
          context,
          workPage<void>(
            Scaffold(
              backgroundColor: Colors.black,
              appBar: AppBar(
                backgroundColor: Colors.black,
                foregroundColor: Colors.white,
                title: Text(
                  file['name'],
                  style: _display(20, color: Colors.white),
                ),
              ),
              body: Center(
                child: FutureBuilder<Uint8List?>(
                  future: bytes,
                  builder: (c, s) {
                    if (s.hasError) return Text(message(s.error!));
                    if (!s.hasData) return const CircularProgressIndicator();
                    return InteractiveViewer(
                      maxScale: 6,
                      child: Image.memory(
                        s.data!,
                        cacheWidth: 1800,
                        errorBuilder: (_, _, _) =>
                            const Text('Image unavailable.'),
                      ),
                    );
                  },
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

class _Discussion extends StatefulWidget {
  const _Discussion(this.work, this.path, this.title, this.upload);
  final _WorkspaceState work;
  final String path, title;
  final bool upload;
  @override
  State<_Discussion> createState() => _DiscussionState();
}

class _DiscussionState extends State<_Discussion> with WidgetsBindingObserver {
  final text = TextEditingController();
  final focus = FocusNode();
  final scroll = ScrollController();
  final comments = <RowData>[], files = <RowData>[];
  bool busy = false, more = false, _newBelow = false;
  bool _refreshing = false, _refreshPending = false;
  int page = 0;
  String? error;
  Timer? _draftTimer;

  String get _draftKey =>
      draftKey('discussion', widget.work.me['id'], widget.path);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    refreshSignal.addListener(_onRefresh);
    text.addListener(_textChanged);
    focus.addListener(_focusChanged);
    _restoreDraft();
    load();
  }

  @override
  void dispose() {
    refreshSignal.removeListener(_onRefresh);
    WidgetsBinding.instance.removeObserver(this);
    _draftTimer?.cancel();
    text.removeListener(_textChanged);
    focus.removeListener(_focusChanged);
    text.dispose();
    focus.dispose();
    scroll.dispose();
    super.dispose();
  }

  void _onRefresh() {
    if (refreshSignal.value.alertsOnly || !mounted) return;
    if (busy || _refreshing) {
      _refreshPending = true;
      return;
    }
    load(silent: true);
  }

  void _drainRefresh() {
    if (mounted && _refreshPending && !busy && !_refreshing) {
      load(silent: true);
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.inactive) {
      _saveDraft();
    }
  }

  void _focusChanged() {
    if (mounted) setState(() {});
  }

  void _textChanged() {
    if (mounted) setState(() {});
    _scheduleDraft();
  }

  Future<void> _restoreDraft() async {
    final raw = await readDraft(_draftKey);
    if (mounted && raw != null && text.text.isEmpty) {
      text.text = raw;
    }
  }

  void _scheduleDraft() {
    _draftTimer?.cancel();
    if (text.text.isEmpty) {
      clearDraft(_draftKey);
      return;
    }
    _draftTimer = Timer(const Duration(milliseconds: 400), _saveDraft);
  }

  void _saveDraft() {
    if (!mounted) return;
    if (text.text.isEmpty) {
      clearDraft(_draftKey);
    } else {
      writeDraft(_draftKey, text.text);
    }
  }

  ({int start, String query})? get _mention {
    if (busy || !focus.hasFocus) return null;
    final value = text.text;
    final cursor = text.selection.isValid
        ? text.selection.extentOffset
        : value.length;
    if (cursor < 0 || cursor > value.length) return null;
    final match = RegExp(r'(?:^|[^A-Za-z0-9._%+@-])@([A-Za-z0-9._-]*)$')
        .firstMatch(value.substring(0, cursor));
    if (match == null) return null;
    final query = (match.group(1) ?? '').toLowerCase();
    return (start: cursor - query.length - 1, query: query);
  }

  List<RowData> get _mentionMatches {
    final token = _mention;
    if (token == null) return const [];
    final found = widget.work.users.where((u) {
      if (u['id'] == widget.work.me['id'] || u['active'] != true) return false;
      final username = (u['username'] ?? '').toString().toLowerCase();
      if (username.isEmpty) return false;
      final name = (u['name'] ?? '').toString().toLowerCase();
      return token.query.isEmpty ||
          username.contains(token.query) ||
          name.contains(token.query);
    }).toList();
    found.sort((a, b) {
      String u(RowData row) => (row['username'] ?? '').toString().toLowerCase();
      final aStart = u(a).startsWith(token.query);
      final bStart = u(b).startsWith(token.query);
      if (aStart != bStart) return aStart ? -1 : 1;
      return widget.work.name(a['id']).compareTo(widget.work.name(b['id']));
    });
    return found;
  }

  void _insertMention(RowData user) {
    final token = _mention;
    if (token == null) return;
    final value = text.value;
    final cursor = value.selection.isValid
        ? value.selection.extentOffset
        : value.text.length;
    final handle = '@${user['username']} ';
    final next = value.text.replaceRange(token.start, cursor, handle);
    text.value = TextEditingValue(
      text: next,
      selection: TextSelection.collapsed(offset: token.start + handle.length),
    );
    focus.requestFocus();
  }

  void _showLatest() {
    if (mounted) setState(() => _newBelow = false);
    _scrollToLatest(animate: true);
  }

  void _scrollToLatest({bool animate = false}) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !scroll.hasClients) return;
      final target = scroll.position.maxScrollExtent;
      if (animate && !MediaQuery.disableAnimationsOf(context)) {
        scroll.animateTo(
          target,
          duration: motion(context) * 2,
          curve: Curves.easeOutCubic,
        );
      } else {
        scroll.jumpTo(target);
      }
    });
  }

  Future<void> load({bool next = false, bool silent = false}) async {
    if (busy) return;
    _refreshPending = false;
    if (silent) _refreshing = true;
    final n = next ? page + 1 : 1;
    final oldOffset = scroll.hasClients ? scroll.offset : 0.0;
    final oldMax = scroll.hasClients ? scroll.position.maxScrollExtent : 0.0;
    if (!silent) {
      setState(() {
        busy = true;
        error = null;
      });
    }
    try {
      final data = await api('${widget.path}/details?page=$n&limit=30');
      if (!mounted) return;
      final fetched = (data['comments'] as List).cast<RowData>();
      final loadedFiles = (data['files'] as List).cast<RowData>();
      if (silent) {
        if (busy) {
          _refreshPending = true;
          return;
        }
        final nearBottom =
            !scroll.hasClients || scroll.position.extentAfter < 100;
        final ids = comments.map((c) => c['id']).toSet();
        final fresh = fetched.where((c) => !ids.contains(c['id'])).isNotEmpty;
        final fetchedIds = fetched.map((c) => c['id']).toSet();
        final merged =
            [
              ...comments.where((c) => !fetchedIds.contains(c['id'])),
              ...fetched.reversed,
            ]..sort((a, b) {
              final byTime = (a['createdAt'] as String? ?? '').compareTo(
                b['createdAt'] as String? ?? '',
              );
              return byTime != 0
                  ? byTime
                  : (a['id'] as String? ?? '').compareTo(
                      b['id'] as String? ?? '',
                    );
            });
        setState(() {
          comments
            ..clear()
            ..addAll(merged);
          final olderFiles = files
              .where((f) => !loadedFiles.any((n) => n['id'] == f['id']))
              .toList();
          files
            ..clear()
            ..addAll(loadedFiles)
            ..addAll(olderFiles);
          error = null;
          if (page == 0) page = 1;
          if (page <= 1) more = data['more'];
          _newBelow = (_newBelow || fresh) && !nearBottom;
        });
        if (fresh && nearBottom) _scrollToLatest();
        return;
      }
      setState(() {
        if (!next) {
          files
            ..clear()
            ..addAll(loadedFiles);
          comments
            ..clear()
            ..addAll(fetched.reversed);
        } else {
          final ids = comments.map((c) => c['id']).toSet();
          comments.insertAll(
            0,
            fetched.reversed.where((c) => !ids.contains(c['id'])),
          );
          for (final file in loadedFiles) {
            if (!files.any((f) => f['id'] == file['id'])) files.add(file);
          }
        }
        more = data['more'];
        page = n;
        if (!next) _newBelow = false;
      });
      if (!next) {
        _scrollToLatest();
      } else {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!mounted || !scroll.hasClients) return;
          final grew = scroll.position.maxScrollExtent - oldMax;
          scroll.jumpTo(
            (oldOffset + grew).clamp(0.0, scroll.position.maxScrollExtent),
          );
        });
      }
    } catch (e) {
      if (!silent) error = message(e);
    } finally {
      if (silent) _refreshing = false;
      if (mounted && !silent) setState(() => busy = false);
      _drainRefresh();
    }
  }

  Future<void> send(bool file) async {
    if (busy) return;
    if (!file && text.text.trim().isEmpty) {
      return notify(context, 'Enter a comment.');
    }
    setState(() => busy = true);
    try {
      if (file) {
        final doc = await native.invokeMapMethod<String, dynamic>(
          'pickDocument',
          {},
        );
        if (doc == null || !mounted) return;
        await api(
          '${widget.path}/files',
          method: 'POST',
          photo: doc['bytes'],
          name: doc['name'],
          mime: doc['mime'],
        );
      } else {
        await api(
          '${widget.path}/comments',
          method: 'POST',
          body: {'text': text.text.trim()},
        );
        if (!mounted) return;
        _draftTimer?.cancel();
        text.clear();
        clearDraft(_draftKey);
      }
      if (mounted) {
        setState(() {
          busy = false;
          _newBelow = false;
        });
        await load();
      }
    } catch (e) {
      if (mounted) notify(context, message(e), kind: Notice.error);
    } finally {
      if (mounted) setState(() => busy = false);
      _drainRefresh();
    }
  }

  List<InlineSpan> _spans(String value, Color mention) {
    final spans = <InlineSpan>[];
    final pattern = RegExp(
      r'(^|[^A-Za-z0-9._%+@-])(@[A-Za-z0-9][A-Za-z0-9._-]{1,38}[A-Za-z0-9_-])',
    );
    var last = 0;
    for (final match in pattern.allMatches(value)) {
      final start = match.start + match.group(1)!.length;
      if (start > last) spans.add(TextSpan(text: value.substring(last, start)));
      spans.add(
        TextSpan(
          text: match.group(2),
          style: TextStyle(color: mention, fontWeight: FontWeight.w600),
        ),
      );
      last = match.end;
    }
    if (last < value.length) spans.add(TextSpan(text: value.substring(last)));
    return spans;
  }

  Widget _filesCard() {
    final c = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Material(
        color: c.surface,
        borderRadius: BorderRadius.circular(20),
        clipBehavior: Clip.antiAlias,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 4),
              child: Row(
                children: [
                  Container(
                    width: 28,
                    height: 28,
                    decoration: BoxDecoration(
                      color: c.primary.withValues(alpha: .1),
                      borderRadius: BorderRadius.circular(9),
                    ),
                    child: PhosphorIcon(
                      PhosphorIconsDuotone.folderOpen,
                      color: c.primary,
                      size: 16,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    'Shared files · ${files.length}',
                    style: _homeText(14, color: c.onSurfaceVariant),
                  ),
                ],
              ),
            ),
            for (final file in files)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 6),
                child: _Attachment(file),
              ),
            const SizedBox(height: 4),
          ],
        ),
      ),
    );
  }

  Widget _bubble(RowData comment) {
    final c = Theme.of(context).colorScheme;
    final dark = c.brightness == Brightness.dark;
    final own = comment['actor'] == widget.work.me['id'];
    final actor = widget.work.name(comment['actor']);
    final textColor = own ? c.onPrimary : c.onSurface;
    final mentionColor = own ? c.onPrimary : c.primary;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        mainAxisAlignment: own
            ? MainAxisAlignment.end
            : MainAxisAlignment.start,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (!own) ...[
            widget.work.face(comment['actor']),
            const SizedBox(width: 8),
          ],
          Flexible(
            child: ConstrainedBox(
              constraints: BoxConstraints(
                maxWidth: MediaQuery.sizeOf(context).width * .74,
              ),
              child: Column(
                crossAxisAlignment: own
                    ? CrossAxisAlignment.end
                    : CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: Text(
                      '${own ? 'You' : actor} · ${stamp(comment['createdAt'])}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: _homeText(12, color: c.onSurfaceVariant),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      color: own ? c.primary : c.surface,
                      borderRadius: BorderRadius.only(
                        topLeft: Radius.circular(own ? 18 : 6),
                        topRight: Radius.circular(own ? 6 : 18),
                        bottomLeft: const Radius.circular(18),
                        bottomRight: const Radius.circular(18),
                      ),
                      border: own
                          ? null
                          : Border.all(
                              color: dark
                                  ? Colors.white.withValues(alpha: .06)
                                  : c.outlineVariant.withValues(alpha: .55),
                            ),
                      boxShadow: own
                          ? null
                          : [
                              BoxShadow(
                                color: Colors.black.withValues(
                                  alpha: dark ? .24 : .05,
                                ),
                                blurRadius: 10,
                                offset: const Offset(0, 3),
                              ),
                            ],
                    ),
                    child: SelectableText.rich(
                      TextSpan(
                        style: TextStyle(
                          fontFamily: 'Inter',
                          fontSize: 15,
                          height: 1.42,
                          color: textColor,
                        ),
                        children: _spans(
                          comment['text'] as String? ?? '',
                          mentionColor,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          if (own) ...[
            const SizedBox(width: 8),
            widget.work.face(comment['actor']),
          ],
        ],
      ),
    );
  }

  Widget _mentionCard(List<RowData> matches) {
    final c = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Material(
        color: c.surface,
        elevation: 4,
        shadowColor: const Color(0x44143161),
        borderRadius: BorderRadius.circular(20),
        clipBehavior: Clip.antiAlias,
        child: Semantics(
          label: 'Mention suggestions',
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 188),
            child: matches.isEmpty
                ? Padding(
                    padding: const EdgeInsets.all(16),
                    child: Text(
                      'No matching members',
                      style: _homeText(14, color: c.onSurfaceVariant),
                    ),
                  )
                : ListView.separated(
                    shrinkWrap: true,
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    itemCount: matches.length,
                    separatorBuilder: (_, _) => Divider(
                      height: 1,
                      indent: 56,
                      color: c.onSurface.withValues(alpha: .08),
                    ),
                    itemBuilder: (_, i) {
                      final user = matches[i];
                      return ListTile(
                        dense: true,
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 12,
                        ),
                        leading: widget.work.face(user['id']),
                        title: Text(
                          widget.work.name(user['id']),
                          style: _homeText(15),
                        ),
                        subtitle: Text(
                          '@${user['username']}',
                          style: _homeText(12, color: c.onSurfaceVariant),
                        ),
                        onTap: () => _insertMention(user),
                      );
                    },
                  ),
          ),
        ),
      ),
    );
  }

  Widget _composer() {
    final c = Theme.of(context).colorScheme;
    final token = _mention;
    final matches = token == null ? const <RowData>[] : _mentionMatches;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (token != null) _mentionCard(matches),
        Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            if (widget.upload) ...[
              IconButton.filledTonal(
                tooltip: 'Attach image or PDF',
                style: IconButton.styleFrom(minimumSize: const Size.square(48)),
                onPressed: busy ? null : () => send(true),
                icon: const PhosphorIcon(
                  PhosphorIconsDuotone.paperclip,
                  size: 20,
                ),
              ),
              const SizedBox(width: 8),
            ],
            Expanded(
              child: TextField(
                controller: text,
                focusNode: focus,
                enabled: !busy,
                minLines: 1,
                maxLines: 4,
                textCapitalization: TextCapitalization.sentences,
                style: _homeText(15),
                decoration: InputDecoration(
                  hintText: 'Comment or @mention',
                  filled: true,
                  fillColor: c.onSurface.withValues(
                    alpha: c.brightness == Brightness.dark ? .08 : .05,
                  ),
                  contentPadding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 13,
                  ),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(24),
                    borderSide: BorderSide.none,
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(24),
                    borderSide: BorderSide.none,
                  ),
                  focusedBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(24),
                    borderSide: BorderSide(color: c.primary, width: 1.25),
                  ),
                  disabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(24),
                    borderSide: BorderSide.none,
                  ),
                ),
              ),
            ),
            const SizedBox(width: 8),
            IconButton.filled(
              tooltip: 'Post comment',
              style: IconButton.styleFrom(minimumSize: const Size.square(48)),
              onPressed: busy ? null : () => send(false),
              icon: const PhosphorIcon(
                PhosphorIconsDuotone.paperPlaneTilt,
                size: 20,
              ),
            ),
          ],
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final kind = widget.path.split('/').first;
    final sky = widget.work.skyAt(switch (kind) {
      'tasks' => 1.0,
      'schedules' => 2.0,
      _ => 0.0,
    });
    final heartbeat =
        busy && comments.isEmpty && files.isEmpty && error == null;
    return Scaffold(
      appBar: AppBar(
        backgroundColor: sky.top,
        toolbarHeight: 68,
        titleSpacing: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Discussion', style: _homeText(20, color: colors.onSurface)),
            const SizedBox(height: 2),
            Text(
              widget.title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: _homeText(12, color: colors.onSurfaceVariant),
            ),
          ],
        ),
      ),
      body: _EditorBody(
        content: Stack(
          fit: StackFit.expand,
          children: [
            Positioned(
              top: 0,
              left: 0,
              right: 0,
              height: 184,
              child: IgnorePointer(child: CustomPaint(painter: sky)),
            ),
            if (busy && !heartbeat)
              const Positioned(
                top: 0,
                left: 0,
                right: 0,
                child: LinearProgressIndicator(minHeight: 2),
              ),
            RefreshIndicator(
              onRefresh: () async {
                if (!busy) await load();
              },
              child: ListView(
                controller: scroll,
                physics: const AlwaysScrollableScrollPhysics(),
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                children: [
                  if (heartbeat)
                    const Padding(
                      padding: EdgeInsets.only(top: 8),
                      child: _LoadingRows(),
                    ),
                  if (error != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: Material(
                        color: colors.surface,
                        borderRadius: BorderRadius.circular(20),
                        child: ListTile(
                          leading: PhosphorIcon(
                            PhosphorIconsDuotone.warningCircle,
                            color: colors.error,
                          ),
                          title: Text(error!, style: _homeText(14)),
                          trailing: TextButton(
                            onPressed: busy ? null : load,
                            child: const Text('Retry'),
                          ),
                        ),
                      ),
                    ),
                  if (files.isNotEmpty) _filesCard(),
                  if (more && comments.isNotEmpty)
                    Center(
                      child: TextButton.icon(
                        onPressed: busy ? null : () => load(next: true),
                        icon: const PhosphorIcon(
                          PhosphorIconsBold.arrowUp,
                          size: 16,
                        ),
                        label: const Text('Load earlier messages'),
                      ),
                    ),
                  if (comments.isEmpty && !busy && error == null)
                    Padding(
                      padding: const EdgeInsets.symmetric(
                        vertical: 28,
                        horizontal: 12,
                      ),
                      child: Column(
                        children: [
                          const SizedBox(
                            width: 140,
                            height: 116,
                            child: _Orbi('orbi'),
                          ),
                          const SizedBox(height: 12),
                          Text('No comments yet', style: _homeText(20)),
                          const SizedBox(height: 6),
                          Text(
                            'Start the conversation or mention a teammate with @username.',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 14,
                              height: 1.4,
                              color: colors.onSurfaceVariant,
                            ),
                          ),
                        ],
                      ),
                    ),
                  for (final comment in comments) _bubble(comment),
                ],
              ),
            ),
            if (_newBelow)
              Positioned(
                left: 0,
                right: 0,
                bottom: 12,
                child: Center(
                  child: FilledButton.tonalIcon(
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(48, 40),
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      textStyle: _homeText(14),
                    ),
                    onPressed: _showLatest,
                    icon: const PhosphorIcon(
                      PhosphorIconsBold.arrowDown,
                      size: 16,
                    ),
                    label: const Text('New messages'),
                  ),
                ),
              ),
          ],
        ),
        footer: _composer(),
      ),
    );
  }
}
