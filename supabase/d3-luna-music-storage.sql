-- Keep the existing images bucket and site-scoped upload policies. If the bucket
-- restricts MIME types, allow audio files without removing its current types.
UPDATE storage.buckets AS bucket
SET allowed_mime_types = ARRAY(
  SELECT DISTINCT mime_type
  FROM unnest(bucket.allowed_mime_types || ARRAY[
    'audio/*',
    'audio/aac',
    'audio/flac',
    'audio/mp4',
    'audio/mpeg',
    'audio/ogg',
    'audio/opus',
    'audio/wav',
    'audio/webm',
    'audio/x-m4a',
    'audio/x-wav'
  ]) AS allowed_types(mime_type)
  ORDER BY mime_type
)
WHERE bucket.id = 'images'
  AND bucket.allowed_mime_types IS NOT NULL;
