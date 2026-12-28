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
  const [source, edit] = useState<File | string>()
  const [preview, show] = useState('')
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
      <FileDrop label={value ? 'Replace logo' : 'Upload logo'} image limit={10} onFile={edit} />
      {value && (
        <Space wrap>
          <Button onClick={() => edit(preview)}>Crop</Button>
          <Button type="text" onClick={() => onChange?.('')}>
            {company ? 'Remove logo' : 'Restore default'}
          </Button>
        </Space>
      )}
      {source && (
        <ImageCrop
          source={source}
          title={company ? 'Crop company logo' : 'Crop workspace logo'}
          close={() => edit(undefined)}
          save={(file) => {
            onChange?.(file)
            message.success(
              company
                ? 'Logo cropped. Save the company to apply.'
                : 'Logo cropped. Save settings to apply.',
            )
          }}
        />
      )}
    </div>
  )
}

export function ImageCrop({
  source,
  title,
  avatar = false,
  close,
  save,
}: {
  source: File | string
  title: string
  avatar?: boolean
  close: () => void
  save: (file: File) => void
}) {
  const message = useFeedback()
  const [image, setImage] = useState<HTMLImageElement>(),
    [crop, move] = useState({ x: 0, y: 0 }),
    [zoom, scale] = useState(1),
    [area, select] = useState<Area>()
  const [saving, setSaving] = useState(false)
  const [removeWhite, setRemoveWhite] = useState(false)
  const [tolerance, setTolerance] = useState(24)
  const output = useMemo(() => {
    if (!area || !image) return
    const canvas = document.createElement('canvas')
    const size = avatar ? 512 : 384
    canvas.width = canvas.height = size
    const context = canvas.getContext('2d')
    if (!context) return
    context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, size, size)
    const pixels = context.getImageData(0, 0, size, size)
    if (removeWhite) {
      clearBackground(pixels, tolerance)
      context.putImageData(pixels, 0, 0)
    }
    const visible = pixels.data.some((v, i) => i % 4 === 3 && v > 0)
    return { canvas, visible, src: canvas.toDataURL() }
  }, [area, image, removeWhite, tolerance, avatar])
  useEffect(() => {
    const img = new Image()
    const src = typeof source === 'string' ? source : URL.createObjectURL(source)
    let active = true
    img.src = src
    void img
      .decode()
      .then(() => {
        if (active) setImage(img)
      })
      .catch(() => {
        if (!active) return
        message.error('Cannot read the image. Choose another PNG or JPEG.')
        close()
      })
    return () => {
      active = false
      if (typeof source !== 'string') URL.revokeObjectURL(src)
    }
  }, [source])
  function apply() {
    if (!output?.visible || saving) return
    setSaving(true)
    output.canvas.toBlob((blob) => {
      setSaving(false)
      if (!blob) return void message.error('Unable to crop image')
      save(new File([blob], avatar ? 'profile-photo.png' : 'logo.png', { type: 'image/png' }))
      close()
    })
  }
  if (!image) return null
  return (
    <Modal
      open
      centered
      title={title}
      okText={avatar ? 'Save photo' : 'Use crop'}
      confirmLoading={saving}
      okButtonProps={{ disabled: !output?.visible }}
      styles={{ body: { maxHeight: '65dvh', overflowY: 'auto' } }}
      onOk={apply}
      onCancel={() => {
        if (!saving) close()
      }}
    >
      <div style={{ height: 'min(31dvh,290px)', position: 'relative', background: '#241c43' }}>
        <Cropper
          image={image.src}
          aspect={1}
          cropShape={avatar ? 'round' : 'rect'}
          crop={crop}
          zoom={zoom}
          minZoom={avatar ? 1 : 0.1}
          restrictPosition={zoom >= 1}
          onCropChange={move}
          onZoomChange={scale}
          onCropComplete={(_, pixels) => select(pixels)}
        />
      </div>
      <p>Drag or use the arrow keys to position the {avatar ? 'photo' : 'logo'}.</p>
      <div className="row">
        Zoom{' '}
        <Slider
          className="grow"
          aria-label="Zoom"
          min={avatar ? 1 : 0.1}
          max={3}
          step={0.01}
          value={zoom}
          onChange={scale}
        />
        {Math.round(zoom * 100)}%
      </div>
      {avatar ? (
        <div className="avatarSamples">
          {[72, 40, 24].map((size) => (
            <img key={size} alt="" width={size} height={size} src={output?.src} />
          ))}
          <small>{typeof source === 'string' ? 'Saved as a new photo' : 'Profile preview'}</small>
        </div>
      ) : (
        <>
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
        </>
      )}
      {output && !output.visible && <small role="alert">No visible image. Adjust the crop.</small>}
    </Modal>
  )
}
