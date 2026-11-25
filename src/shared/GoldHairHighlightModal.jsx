import { useCallback, useEffect, useRef, useState } from 'react';
import './gold-hair-highlight.css';

const GOLD_COLOR = '#e5c27b';

export default function GoldHairHighlightModal({
  file,
  uploading = false,
  onApply,
  onUseOriginal,
  onClose,
}) {
  const imageRef = useRef(null);
  const overlayRef = useRef(null);
  const drawingRef = useRef(false);
  const hasHighlightsRef = useRef(false);
  const [imageUrl, setImageUrl] = useState('');
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [brushSize, setBrushSize] = useState(24);
  const [intensity, setIntensity] = useState(38);
  const [hasHighlights, setHasHighlights] = useState(false);
  const [brushCursor, setBrushCursor] = useState(null);
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const fitImage = useCallback(() => {
    const image = imageRef.current;
    if (!image?.naturalWidth || !image?.naturalHeight) return;

    const maxWidth = Math.max(240, Math.min(640, window.innerWidth - 64));
    const maxHeight = Math.max(240, Math.min(560, window.innerHeight * 0.54));
    const scale = Math.min(1, maxWidth / image.naturalWidth, maxHeight / image.naturalHeight);
    setStageSize({
      width: Math.round(image.naturalWidth * scale),
      height: Math.round(image.naturalHeight * scale),
    });

    const overlay = overlayRef.current;
    if (overlay && (overlay.width !== image.naturalWidth || overlay.height !== image.naturalHeight)) {
      overlay.width = image.naturalWidth;
      overlay.height = image.naturalHeight;
      hasHighlightsRef.current = false;
      setHasHighlights(false);
    }
  }, []);

  useEffect(() => {
    window.addEventListener('resize', fitImage);
    return () => window.removeEventListener('resize', fitImage);
  }, [fitImage]);

  useEffect(() => {
    const handlePointerMove = (event) => {
      if (!drawingRef.current || !overlayRef.current) return;
      const point = getCanvasPoint(event);
      if (!point) return;
      const context = overlayRef.current.getContext('2d');
      context.lineTo(point.x, point.y);
      context.stroke();
    };
    const endPointerStroke = () => {
      drawingRef.current = false;
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', endPointerStroke);
    window.addEventListener('pointercancel', endPointerStroke);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', endPointerStroke);
      window.removeEventListener('pointercancel', endPointerStroke);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !uploading && !working) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, uploading, working]);

  const getCanvasPoint = (event) => {
    const canvas = overlayRef.current;
    const rect = canvas?.getBoundingClientRect();
    if (!canvas || !rect?.width || !rect?.height) return null;
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
      scale: canvas.width / rect.width,
      viewX: event.clientX - rect.left,
      viewY: event.clientY - rect.top,
    };
  };

  const updateBrushCursor = (event) => {
    const point = getCanvasPoint(event);
    if (point) setBrushCursor({ x: point.viewX, y: point.viewY });
  };

  const beginStroke = (event) => {
    if (uploading || working || !overlayRef.current) return;
    const point = getCanvasPoint(event);
    if (!point) return;

    event.preventDefault();
    setBrushCursor({ x: point.viewX, y: point.viewY });
    const context = overlayRef.current.getContext('2d');
    context.globalCompositeOperation = 'source-over';
    context.globalAlpha = 1;
    context.strokeStyle = GOLD_COLOR;
    context.lineWidth = brushSize * point.scale;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    context.moveTo(point.x, point.y);
    context.lineTo(point.x + 0.01, point.y + 0.01);
    context.stroke();
    drawingRef.current = true;
    hasHighlightsRef.current = true;
    setHasHighlights(true);
  };

  const clearHighlights = () => {
    const canvas = overlayRef.current;
    if (!canvas) return;
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    hasHighlightsRef.current = false;
    setHasHighlights(false);
  };

  const saveHighlightedImage = async () => {
    const image = imageRef.current;
    const overlay = overlayRef.current;
    if (!image?.naturalWidth || !overlay) return;
    if (!hasHighlightsRef.current) {
      setError('Drag the gold brush over the hair first. The sliders adjust the brush; they do not paint automatically.');
      return;
    }

    setError('');
    setWorking(true);
    try {
      const output = document.createElement('canvas');
      const outputScale = Math.min(1, 2200 / Math.max(image.naturalWidth, image.naturalHeight));
      output.width = Math.round(image.naturalWidth * outputScale);
      output.height = Math.round(image.naturalHeight * outputScale);
      const context = output.getContext('2d');
      if (!context) throw new Error('Your browser could not prepare the highlighted image.');
      context.fillStyle = '#fbf9f4';
      context.fillRect(0, 0, output.width, output.height);
      context.drawImage(image, 0, 0, output.width, output.height);
      context.globalCompositeOperation = 'soft-light';
      context.globalAlpha = intensity / 100;
      context.drawImage(overlay, 0, 0, output.width, output.height);
      const blob = await new Promise((resolve, reject) => {
        output.toBlob(
          (result) => result
            ? resolve(result)
            : reject(new Error('Your browser could not create the highlighted image.')),
          'image/jpeg',
          0.9,
        );
      });
      if (blob.size > 5 * 1024 * 1024) {
        throw new Error('This photo is still larger than 5 MB after processing. Try a smaller image.');
      }

      const saved = await onApply(blob, hasHighlightsRef.current);
      if (saved !== false) onClose();
    } catch (saveError) {
      setError(saveError.message || 'Could not apply the hair highlights. Please try again.');
    } finally {
      setWorking(false);
    }
  };

  const useOriginal = async () => {
    setError('');
    setWorking(true);
    try {
      const saved = await onUseOriginal(file);
      if (saved !== false) onClose();
    } catch (saveError) {
      setError(saveError.message || 'Could not upload this photo. Please try again.');
    } finally {
      setWorking(false);
    }
  };

  const busy = uploading || working;

  return (
    <div
      className="gold-hair-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gold-hair-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section className="gold-hair-modal">
        <header className="gold-hair-header">
          <div>
            <p className="gold-hair-eyebrow">PORTRAIT FINISH</p>
            <h2 id="gold-hair-title">Add a touch of gold</h2>
            <p className="gold-hair-instructions">Drag the gold brush across the hair. Adjust intensity to preview the effect; your original stays unchanged.</p>
          </div>
          <button type="button" className="gold-hair-close" onClick={onClose} disabled={busy} aria-label="Close editor">
            ×
          </button>
        </header>

        <div className="gold-hair-stage-wrap">
          {imageUrl && (
            <div className="gold-hair-stage" style={{ width: stageSize.width || 'auto', height: stageSize.height || 'auto' }}>
              <img
                ref={imageRef}
                src={imageUrl}
                alt="Portrait to highlight"
                onLoad={fitImage}
                draggable={false}
              />
              <canvas
                ref={overlayRef}
                className="gold-hair-brush-layer"
                aria-label="Paint over hair to add gold highlights"
                style={{ opacity: intensity / 100 }}
                onPointerDown={beginStroke}
                onPointerMove={updateBrushCursor}
                onPointerLeave={() => {
                  if (!drawingRef.current) setBrushCursor(null);
                }}
              />
              {brushCursor && (
                <span
                  className="gold-hair-brush-cursor"
                  aria-hidden="true"
                  style={{
                    left: brushCursor.x,
                    top: brushCursor.y,
                    width: brushSize,
                    height: brushSize,
                  }}
                />
              )}
            </div>
          )}
        </div>

        <div className="gold-hair-controls">
          <label>
            <span>Brush size <strong>{brushSize}px</strong></span>
            <input
              type="range"
              min="8"
              max="56"
              value={brushSize}
              onChange={(event) => setBrushSize(Number(event.target.value))}
              disabled={busy}
            />
          </label>
          <label>
            <span>Gold intensity <strong>{intensity}%</strong></span>
            <input
              type="range"
              min="15"
              max="65"
              value={intensity}
              onChange={(event) => setIntensity(Number(event.target.value))}
              disabled={busy}
            />
          </label>
          <button type="button" className="gold-hair-clear" onClick={clearHighlights} disabled={busy || !hasHighlights}>
            Clear highlights
          </button>
        </div>

        <p className="gold-hair-privacy">
          {hasHighlights
            ? 'Gold is previewed on the painted area. The photo is uploaded only after you apply it.'
            : 'Move the brush over the photo and drag across the hair. Changing the sliders alone does not paint.'}
        </p>
        {error && <p className="gold-hair-error" role="alert">{error}</p>}

        <footer className="gold-hair-footer">
          <button type="button" className="gold-hair-original" onClick={useOriginal} disabled={busy}>
            Use photo as-is
          </button>
          <button type="button" className="gold-hair-apply" onClick={saveHighlightedImage} disabled={busy || !stageSize.width}>
            {busy ? 'Uploading…' : 'Apply highlights & upload'}
          </button>
        </footer>
      </section>
    </div>
  );
}
