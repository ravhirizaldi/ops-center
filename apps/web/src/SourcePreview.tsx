import CodeMirror, { EditorView, type Extension } from '@uiw/react-codemirror'
import { LanguageDescription } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { useUI } from './store'

export async function sourcePreview(name: string, text: string) {
  const language = LanguageDescription.matchFilename(languages, name.replace(/\.(cfg|conf)$/i, '.ini'))
  const extensions: Extension[] = [
    EditorView.contentAttributes.of({ tabindex: '0', 'aria-label': name, 'aria-readonly': 'true' }),
  ]
  const syntax = await language?.load().catch(() => null)
  if (syntax) extensions.push(syntax)
  return <SourcePreview text={text} extensions={extensions} />
}

function SourcePreview({ text, extensions }: { text: string; extensions: Extension[] }) {
  const dark = useUI((state) => state.dark)
  return (
    <CodeMirror
      className="sourcePreview"
      value={text}
      height="100%"
      theme={dark ? 'dark' : 'light'}
      extensions={extensions}
      readOnly
      editable={false}
      indentWithTab={false}
      basicSetup={{
        history: false,
        autocompletion: false,
        closeBrackets: false,
        highlightActiveLine: false,
        highlightActiveLineGutter: false,
      }}
    />
  )
}
