import { useState } from 'react'
import { Button } from 'antd'
import { ChevronDown, ChevronRight, Copy } from 'lucide-react'
import { JsonView, allExpanded, collapseAllNested } from 'react-json-view-lite'
import 'react-json-view-lite/dist/index.css'
import { useFeedback } from './Feedback'

export default function JsonTree({ data }: { data: { before: unknown; after: unknown } }) {
  const [expanded, setExpanded] = useState(true)
  const feedback = useFeedback()
  async function copy() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2))
      feedback.success('JSON copied')
    } catch {
      feedback.error('Allow clipboard access and try again.', 'Could not copy JSON')
    }
  }
  return (
    <div className="changeJson">
      <div className="row">
        <Button
          type="text"
          size="small"
          icon={expanded ? <ChevronDown /> : <ChevronRight />}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Collapse all' : 'Expand all'}
        </Button>
        <div className="spacer" />
        <Button type="text" size="small" icon={<Copy />} onClick={copy}>
          Copy JSON
        </Button>
      </div>
      <JsonView
        data={data}
        aria-label="Recorded values before and after"
        clickToExpandNode
        shouldExpandNode={expanded ? allExpanded : collapseAllNested}
        style={{
          container: 'changeTree',
          label: 'jsonKey',
          clickableLabel: 'jsonKey jsonToggle',
          nullValue: 'jsonNull',
          numberValue: 'jsonNumber',
          booleanValue: 'jsonBoolean',
          stringValue: 'jsonString',
          punctuation: 'jsonPunctuation',
          stringifyStringValues: true,
          quotesForFieldNames: true,
        }}
      />
    </div>
  )
}
