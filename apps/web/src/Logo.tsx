import { useEffect, useMemo, useState } from 'react'
import { Button, Checkbox, Modal, Slider, Space } from 'antd'
import { useFeedback } from './Feedback'
import { FileDrop } from './FileDrop'
import Cropper, { type Area } from 'react-easy-crop'
import './logo.css'

// Flood from the edges so white lettering enclosed by the mark stays intact.
function clearBackground({ data, width, height }: ImageData, tolerance: number) {
  const queue = new Uint32Array(width * height)
  const visited = new Uint8Array(queue.length)
  let count = 0
  function visit(pixel: number) {
    if (visited[pixel]) return
    visited[pixel] = 1
    const i = pixel * 4
    if (data[i + 3] && Math.min(data[i], data[i + 1], data[i + 2]) < 255 - tolerance) return
    data[i + 3] = 0
    queue[count++] = pixel
  }
  for (let x = 0; x < width; x++) {
    visit(x)
    visit((height - 1) * width + x)
  }
  for (let y = 0; y < height; y++) {
    visit(y * width)
    visit(y * width + width - 1)
  }
  for (let i = 0; i < count; i++) {
    const pixel = queue[i]
    if (pixel % width) visit(pixel - 1)
    if (pixel % width !== width - 1) visit(pixel + 1)
    if (pixel >= width) visit(pixel - width)
    if (pixel + width < queue.length) visit(pixel + width)
  }
}

export default function Logo({
  value,
  onChange,
  company = false,
}: {
  value?: string | File | null
  onChange?: (file: File | '') => void
  company?: boolean
}) {
  const message = useFeedback()
  const [image, setImage] = useState<HTMLImageElement>(),
    [crop, move] = useState({ x: 0, y: 0 }),
    [zoom, scale] = useState(1),
    [area, select] = useState<Area>()
  const [preview, show] = useState('')
  const [removeWhite, setRemoveWhite] = useState(false)
  const [tolerance, setTolerance] = useState(24)
  const output = useMemo(() => {
    if (!area || !image) return
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 384
    const context = canvas.getContext('2d')
    if (!context) return
    context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, 384, 384)
    const pixels = context.getImageData(0, 0, 384, 384)
    if (removeWhite) {
      clearBackground(pixels, tolerance)
      context.putImageData(pixels, 0, 0)
    }
    const visible = pixels.data.some((v, i) => i % 4 === 3 && v > 0)
    return { canvas, visible, src: canvas.toDataURL() }
  }, [area, image, removeWhite, tolerance])
  useEffect(() => {
    const src =
      value instanceof File
        ? URL.createObjectURL(value)
        : value
          ? `/api/files/${value}?preview=1`
          : company
            ? ''
            : '/mark.svg'
    show(src)
    return () => {
      if (value instanceof File) URL.revokeObjectURL(src)
    }
  }, [value, company])
  async function edit(src: string) {
    const img = new Image()
    img.src = src
    try {
      await img.decode()
      move({ x: 0, y: 0 })
      scale(1)
      setRemoveWhite(false)
      setTolerance(24)
      select(undefined)
      setImage(img)
    } catch {
      message.error('Cannot read the image. Choose another PNG or JPEG.')
    }
  }
  function apply() {
    if (!output?.visible) return
    output.canvas.toBlob((blob) => {
      if (!blob) return void message.error('Unable to crop image')
      onChange?.(new File([blob], 'logo.png', { type: 'image/png' }))
      message.success(
        company ? 'Logo cropped. Save the company to apply.' : 'Logo cropped. Save settings to apply.',
      )
      setImage(undefined)
    })
  }
  return (
    <div className="workspaceLogo">
      {(!company || value) && (
        <img
          alt={company ? 'Company logo preview' : 'Workspace logo preview'}
          width={72}
          height={72}
          style={{ objectFit: 'contain', background: '#241c43', padding: 6, borderRadius: 6 }}
          src={preview || undefined}
        />
      )}
      <FileDrop
        label={value ? 'Replace logo' : 'Upload logo'}
        image
        limit={10}
        onFile={(f) => {
          const reader = new FileReader()
          reader.onload = () => void edit(String(reader.result))
          reader.onerror = () => message.error('Unable to read this image')
          reader.readAsDataURL(f)
        }}
      />
      {value && (
        <Space wrap>
          <Button onClick={() => edit(preview)}>Crop</Button>
          <Button type="text" onClick={() => onChange?.('')}>
            {company ? 'Remove logo' : 'Restore default'}
          </Button>
        </Space>
      )}
      {image && (
        <Modal
          open
          centered
          title={company ? 'Crop company logo' : 'Crop workspace logo'}
          okText="Use crop"
          okButtonProps={{ disabled: !output?.visible }}
          styles={{ body: { maxHeight: '65dvh', overflowY: 'auto' } }}
          onOk={apply}
          onCancel={() => setImage(undefined)}
        >
          <div style={{ height: 'min(31dvh,290px)', position: 'relative', background: '#241c43' }}>
            <Cropper
              image={image.src}
              aspect={1}
              crop={crop}
              zoom={zoom}
              minZoom={0.1}
              restrictPosition={zoom >= 1}
              onCropChange={move}
              onZoomChange={scale}
              onCropComplete={(_, pixels) => select(pixels)}
            />
          </div>
          <p>Drag or use the arrow keys to position the logo.</p>
          <div className="row">
            Zoom{' '}
            <Slider
              className="grow"
              aria-label="Zoom"
              min={0.1}
              max={3}
              step={0.01}
              value={zoom}
              onChange={scale}
            />
            {Math.round(zoom * 100)}%
          </div>
          <Checkbox checked={removeWhite} onChange={(e) => setRemoveWhite(e.target.checked)}>
            Remove white background
          </Checkbox>
          {removeWhite && (
            <div className="row">
              Tolerance{' '}
              <Slider
                className="grow"
                aria-label="White tolerance"
                value={tolerance}
                onChange={setTolerance}
              />
              {tolerance}
            </div>
          )}
          <div className="logoSamples">
            <img alt="Logo on light background" src={output?.src} />
            <img alt="Logo on plum background" src={output?.src} />
          </div>
          {output && !output.visible && (
            <small role="alert">No visible logo. Adjust the crop or reduce the tolerance.</small>
          )}
        </Modal>
      )}
    </div>
  )
}
