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
    final image = file['mime'].startsWith('image/');
    return ListTile(
      contentPadding: EdgeInsets.zero,
      leading: PhosphorIcon(
        image ? PhosphorIconsDuotone.image : PhosphorIconsDuotone.fileText,
      ),
      title: Text(file['name']),
      subtitle: Text('${(file['size'] / 1024).ceil()} KB'),
      trailing: IconButton(
        tooltip: 'Save file',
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

class _DiscussionState extends State<_Discussion> {
  final text = TextEditingController();
  final comments = <RowData>[], files = <RowData>[];
  bool busy = false, more = false;
  int page = 0;
  String? error;
  @override
  void initState() {
    super.initState();
    load();
  }

  @override
  void dispose() {
    text.dispose();
    super.dispose();
  }

  Future<void> load({bool next = false}) async {
    final n = next ? page + 1 : 1;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final data = await api('${widget.path}/details?page=$n&limit=30');
      if (!next) {
        files.clear();
        comments.clear();
      }
      files.addAll((data['files'] as List).cast<RowData>());
      comments.addAll((data['comments'] as List).cast<RowData>());
      more = data['more'];
      page = n;
    } catch (e) {
      error = message(e);
    } finally {
      if (mounted) setState(() => busy = false);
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
        text.clear();
      }
      if (mounted) await load();
    } catch (e) {
      if (mounted) notify(context, message(e), kind: Notice.error);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      backgroundColor: _pageColor(context, _sky),
      title: Text(widget.title, style: _display(21), maxLines: 2),
    ),
    body: SafeArea(
      child: Column(
        children: [
          if (busy) const LinearProgressIndicator(),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () async {
                if (!busy) await load();
              },
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.all(16),
                children: [
                  if (error != null)
                    ListTile(
                      title: Text(error!),
                      trailing: TextButton(
                        onPressed: load,
                        child: const Text('Retry'),
                      ),
                    ),
                  if (files.isNotEmpty)
                    widget.work.heading('Files · ${files.length}'),
                  for (final file in files) _Attachment(file),
                  widget.work.heading('Discussion'),
                  if (comments.isEmpty && !busy && error == null)
                    Column(
                      children: [
                        _art('field-notes', width: 180),
                        const Text('No comments yet.'),
                      ],
                    ),
                  for (final comment in comments)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: CircleAvatar(
                        backgroundColor: _sky,
                        foregroundColor: _ink,
                        child: Text(
                          widget.work
                              .name(comment['actor'])
                              .characters
                              .take(1)
                              .toString()
                              .toUpperCase(),
                        ),
                      ),
                      title: Text(
                        '${widget.work.name(comment['actor'])} · ${stamp(comment['createdAt'])}',
                        style: Theme.of(context).textTheme.labelLarge,
                      ),
                      subtitle: SelectableText(
                        comment['text'],
                        style: Theme.of(context).textTheme.bodyLarge,
                      ),
                    ),
                  if (more)
                    TextButton(
                      onPressed: busy ? null : () => load(next: true),
                      child: const Text('Load more'),
                    ),
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 8, 16),
            child: Row(
              children: [
                if (widget.upload)
                  IconButton(
                    tooltip: 'Attach image or PDF',
                    onPressed: busy ? null : () => send(true),
                    icon: const PhosphorIcon(PhosphorIconsDuotone.paperclip),
                  ),
                Expanded(
                  child: TextField(
                    controller: text,
                    enabled: !busy,
                    minLines: 1,
                    maxLines: 4,
                    decoration: const InputDecoration(
                      hintText: 'Comment or @mention',
                    ),
                  ),
                ),
                IconButton.filled(
                  tooltip: 'Post comment',
                  onPressed: busy ? null : () => send(false),
                  icon: const PhosphorIcon(PhosphorIconsDuotone.paperPlaneTilt),
                ),
              ],
            ),
          ),
        ],
      ),
    ),
  );
}
